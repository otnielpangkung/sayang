"""Regenerate data/budget-2026.json from the source PDF (requires pypdf)."""
import csv
import json
import re
from pathlib import Path
from pypdf import PdfReader

ROOT = Path(__file__).resolve().parents[1]
accounts = list(csv.DictReader((ROOT / 'data/account.csv').open(encoding='utf-8-sig')))
account_ids = {r['accountCode']: int(r['id']) for r in accounts}
data = {k: [] for k in ['Outputs', 'SubOutputs', 'Komponens', 'SubKomponens', 'Items']}
indexes = {k: {} for k in data}
output = suboutput = komponen = subkomponen = account = current = None
pending = ''
pending_amount = None
fund_type = None
expected_totals = {k: {} for k in data if k != 'Items'}
account_groups = []


def amount_from_line(line, left, right):
    value = line[left:right].strip()
    assert re.fullmatch(r'\d+(?:,\d{3})*', value), f'Invalid/missing JUMLAH BIAYA: {line}'
    return int(value.replace(',', ''))

def add(table, key, name, **fields):
    if key in indexes[table]:
        row = indexes[table][key]
    else:
        row = dict(id=len(data[table])+1, name=name, **fields)
        data[table].append(row)
        indexes[table][key] = row
    return row

def description(body):
    body = body.strip()
    part = re.split(r'\s{3,}', body)[0] if body else ''
    return '' if re.match(r'^[\d,]+(?:\.\d+)?(?:\s|$)', part) else part

reader = PdfReader(next((ROOT / 'data').glob('*.pdf')))
for page in reader.pages:
    lines = page.extract_text(extraction_mode='layout').splitlines()
    start = next(i for i,l in enumerate(lines) if re.match(r'\s*\(1\)', l))
    columns = [m.start() for m in re.finditer(r'\(\d\)', lines[start])]
    amount_left = (columns[3] + columns[4]) // 2
    amount_right = (columns[4] + columns[5]) // 2 + 3
    for line in lines[start+1:]:
        if not line.strip():
            continue
        m = re.match(r'^\s*(\d{4}\.[A-Z]{3}(?:\.[A-Z0-9]{3})?|\d{6}|\d{3}|[A-Z]{1,2})\s{2,}(.*)$', line)
        if m:
            code, body = m.groups()
            name = description(body)
            if pending:
                name = (pending + ' ' + name).strip()
                pending = ''
            if re.fullmatch(r'\d{4}\.[A-Z]{3}', code):
                existing_output = code in indexes['Outputs']
                output = add('Outputs', code, f'{code} {name}'.strip(), year='2026')
                suboutput = komponen = subkomponen = account = None
                current = {'name': name} if existing_output else output
            elif '.' in code:
                assert output and code.startswith(output['name'].split()[0] + '.')
                suboutput = add('SubOutputs', code, f'{code} {name}'.strip(), OutputId=output['id'])
                komponen = subkomponen = account = None
                current = suboutput
            elif len(code) == 3:
                assert suboutput
                komponen = add('Komponens', (suboutput['id'], code), f'{code} {name}'.strip(), OutputId=output['id'], SubOutputId=suboutput['id'])
                subkomponen = account = None
                current = komponen
            elif code.isalpha():
                assert komponen
                subkomponen = add('SubKomponens', (komponen['id'], code), f'{code} {name}'.strip(), OutputId=output['id'], SubOutputId=suboutput['id'], KomponenId=komponen['id'])
                account = current = None
                current = subkomponen
            else:
                assert code in account_ids, f'Account missing from CSV: {code}'
                account = account_ids[code]
                fund_type = line.split()[-1]
                assert fund_type in ('RM', 'PNP'), f'Unknown fund type: {line}'
                account_groups.append({'expected': amount_from_line(line, amount_left, amount_right), 'items': [], 'code': code})
                current = {'name': name}
            if not re.fullmatch(r'\d{6}', code):
                table, row = ('Outputs', output) if re.fullmatch(r'\d{4}\.[A-Z]{3}', code) else ('SubOutputs', suboutput) if '.' in code else ('Komponens', komponen) if len(code) == 3 else ('SubKomponens', subkomponen)
                totals = expected_totals[table]
                value = amount_from_line(line, amount_left, amount_right) if line[amount_left:amount_right].strip() else pending_amount
                assert value is not None, f'Missing subtotal: {line}'
                totals[row['id']] = totals.get(row['id'], 0) + value
            pending_amount = None
            continue
        item = re.match(r'^\s*-\s+(.*)', line)
        if item:
            assert all([output, suboutput, komponen, subkomponen, account]), line
            current = add('Items', len(data['Items']), (pending + ' ' + description(item[1])).strip(), OutputId=output['id'], SubOutputId=suboutput['id'], KomponenId=komponen['id'], SubKomponenId=subkomponen['id'], AccountId=account)
            amount = amount_from_line(line, amount_left, amount_right) if line[amount_left:amount_right].strip() else pending_amount
            assert amount is not None, f'Missing item amount: {line}'
            current['amount'] = str(amount)
            pending_amount = None
            current['fundType'] = fund_type
            account_groups[-1]['items'].append(current)
            pending = ''
            continue
        if re.match(r'^\s*>', line):
            current = {'name': name}
            continue
        if re.fullmatch(r'\d+(?:,\d{3})*', line[amount_left:amount_right].strip()):
            pending_amount = amount_from_line(line, amount_left, amount_right)
        # Only text in the description column; ignore location, KPPN and units.
        leading = len(line)-len(line.lstrip())
        if 17 <= leading <= 30:
            part = description(line)
            if not part or part.startswith(('Lokasi', '(KPPN')):
                continue
            # Some centered headings begin above their code, alongside volume.
            if re.search(r'\s{2,}\d[\d,.]*\s', line.strip()):
                pending = part
            elif current:
                current['name'] += ' ' + part
            else:
                raise ValueError(f'Unassigned description: {line}')

for table, rows in data.items():
    for row in rows:
        assert len(row['name']) <= 255, (table, row)
        assert row['name'].strip()
for group in account_groups:
    actual = sum(int(row['amount']) for row in group['items'])
    assert actual == group['expected'], f'Account {group["code"]}: {actual} != {group["expected"]}'
for table, totals in expected_totals.items():
    parent_field = {'Outputs': 'OutputId', 'SubOutputs': 'SubOutputId', 'Komponens': 'KomponenId', 'SubKomponens': 'SubKomponenId'}[table]
    for parent_id, expected in totals.items():
        actual = sum(int(row['amount']) for row in data['Items'] if row[parent_field] == parent_id)
        assert actual == expected, f'{table} {parent_id}: {actual} != {expected}'
allocation = int(re.search(r'ALOKASI\s+Rp\.\s+([\d,]+)', reader.pages[0].extract_text(extraction_mode='layout'))[1].replace(',', ''))
assert sum(int(row['amount']) for row in data['Items']) == allocation
(ROOT / 'data/budget-2026.json').write_text(json.dumps(data, ensure_ascii=False, indent=2)+'\n', encoding='utf-8')
print({k:len(v) for k,v in data.items()})



