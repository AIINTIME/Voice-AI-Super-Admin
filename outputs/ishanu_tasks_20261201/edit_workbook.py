from pathlib import Path
from copy import deepcopy
import hashlib
import json
import re
import zipfile
import xml.etree.ElementTree as ET


ROOT = Path(__file__).resolve().parents[2]
SOURCE = Path(r'D:\All Downloads\Ishanu Tasks List.xlsx')
OUTPUT = Path(__file__).with_name('Ishanu Tasks List - Updated.xlsx')
NS = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main'
Q = lambda name: f'{{{NS}}}{name}'


def cell(address, value, style=3):
    result = ET.Element(Q('c'), {'r': address, 's': str(style)})
    if isinstance(value, str):
        result.set('t', 'inlineStr')
        ET.SubElement(ET.SubElement(result, Q('is')), Q('t')).text = value
    else:
        ET.SubElement(result, Q('v')).text = str(value)
    return result


source_hash = hashlib.sha256(SOURCE.read_bytes()).hexdigest()
sidebar = (ROOT / 'frontend/app/components/super-admin-sidebar.tsx').read_text(encoding='utf-8')
founder_section = sidebar.split('title: t("sidebar.section.founder"', 1)[1].split('title: t(', 1)[0]
pages = re.findall(r'label: t\("sidebar\.nav\.[^"]+", "([^"]+)"\)', founder_section)
assert len(pages) == 6 and len(set(pages)) == 6, pages

with zipfile.ZipFile(SOURCE) as original:
    for prefix, namespace in re.findall(r'xmlns(?::([\w]+))?="([^"]+)"', original.read('xl/worksheets/sheet1.xml').decode()):
        ET.register_namespace(prefix, namespace)
    sheet = ET.fromstring(original.read('xl/worksheets/sheet1.xml'))
    styles = ET.fromstring(original.read('xl/styles.xml'))
    data = sheet.find(Q('sheetData'))
    original_rows = deepcopy(data)

    # Insert the requested serial-number column before the supplied template.
    for row in data:
        for entry in row:
            letter, number = re.fullmatch(r'([A-E])(\d+)', entry.get('r')).groups()
            entry.set('r', chr(ord(letter) + 1) + number)
        row.insert(0, cell('A' + row.get('r'), 'SNO' if row.get('r') == '1' else 1, 1 if row.get('r') == '1' else 3))
    data[0].append(cell('G1', 'DEADLINE', 1))

    # Extend the template's existing Arial style with a numeric duration format.
    formats = styles.find(Q('numFmts'))
    ET.SubElement(formats, Q('numFmt'), {'numFmtId': '165', 'formatCode': '0" days"'})
    formats.set('count', str(len(formats)))
    xfs = styles.find(Q('cellXfs'))
    duration_style = deepcopy(xfs[3])
    duration_style.set('numFmtId', '165')
    duration_style.set('applyNumberFormat', '1')
    xfs.append(duration_style)
    xfs.set('count', str(len(xfs)))

    for serial, page in enumerate(pages, start=2):
        row_number = serial + 1
        row = ET.SubElement(data, Q('row'), {'r': str(row_number)})
        for column, value, style in [
            ('A', serial, 3),
            ('C', page, 3),
            ('D', 'Super Admin - Founders Section', 3),
            ('F', 'Pending', 3),
            ('G', 2, 4),
        ]:
            row.append(cell(f'{column}{row_number}', value, style))

    # Fit the affected headers and the added section names without changing fonts.
    columns = sheet.find(Q('cols'))
    columns.clear()
    for index, width in enumerate([9, 23, 29.88, 36, 27, 13, 16], start=1):
        ET.SubElement(columns, Q('col'), {
            'min': str(index), 'max': str(index), 'width': str(width), 'customWidth': '1',
        })
    sheet.find(Q('dataValidations')).find(Q('dataValidation')).set('sqref', 'F2:F8')

    replacements = {
        'xl/worksheets/sheet1.xml': ET.tostring(sheet, encoding='utf-8', xml_declaration=True),
        'xl/styles.xml': ET.tostring(styles, encoding='utf-8', xml_declaration=True),
    }
    with zipfile.ZipFile(OUTPUT, 'w', compression=zipfile.ZIP_DEFLATED) as updated:
        for info in original.infolist():
            updated.writestr(deepcopy(info), replacements.get(info.filename, original.read(info.filename)))

    with zipfile.ZipFile(OUTPUT) as updated:
        assert updated.testzip() is None
        assert original.namelist() == updated.namelist()
        for part in original.namelist():
            if part not in replacements:
                assert original.read(part) == updated.read(part), part
        checked = ET.fromstring(updated.read('xl/worksheets/sheet1.xml'))
        checked_rows = checked.find(Q('sheetData'))
        # The supplied first entry keeps its date, pending status and blank task.
        for before, after in zip(original_rows[1], list(checked_rows[1])[1:]):
            before.set('r', after.get('r'))
            assert ET.tostring(before) == ET.tostring(after)
        assert len(checked_rows) == 8
        for serial, row in enumerate(list(checked_rows)[2:], start=2):
            entries = {c.get('r')[0]: c for c in row}
            assert entries['A'].find(Q('v')).text == str(serial)
            assert entries['C'].find(Q('is')).find(Q('t')).text == pages[serial-2]
            assert entries['F'].find(Q('is')).find(Q('t')).text == 'Pending'
            assert entries['G'].find(Q('v')).text == '2'
            assert entries['G'].get('s') == '4'
            assert 'B' not in entries and 'E' not in entries
        assert checked.find(Q('dataValidations')).find(Q('dataValidation')).get('sqref') == 'F2:F8'
        assert all(c.get('t') != 'e' for c in checked.iter(Q('c')))

assert hashlib.sha256(SOURCE.read_bytes()).hexdigest() == source_hash
print(json.dumps({'output': str(OUTPUT), 'pages': pages, 'serials': '2-7', 'deadline': '2 days per page', 'source_unchanged': True}))
