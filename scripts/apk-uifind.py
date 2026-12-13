#!/usr/bin/env python3
"""Print tap candidates for a label in a uiautomator dump, biggest first: "x y area".

A label is usually a TextView inside the clickable control that owns it, so the clickable ancestor's
centre is what gets tapped. The caller taps the first line and checks that the screen changed.
"""
import re
import sys
import xml.etree.ElementTree as ET

path, needles = sys.argv[1], sys.argv[2:]
try:
    root = ET.parse(path).getroot()
except Exception:
    sys.exit(0)

screen = root.find('node')
W = H = 0
m = re.match(r'\[(\d+),(\d+)\]\[(\d+),(\d+)\]', (screen.get('bounds') if screen is not None else '') or '')
if m:
    W, H = int(m.group(3)), int(m.group(4))

parent = {child: node for node in root.iter('node') for child in node}


def clickable_centre(node):
    cur = node
    while cur is not None:
        if cur.get('clickable') == 'true':
            m = re.match(r'\[(\d+),(\d+)\]\[(\d+),(\d+)\]', cur.get('bounds') or '')
            if m:
                x1, y1, x2, y2 = map(int, m.groups())
                if x2 > x1 and y2 > y1:
                    return ((x2 - x1) * (y2 - y1), (x1 + x2) // 2, (y1 + y2) // 2)
        cur = parent.get(cur)
    return None


out = []
for node in root.iter('node'):
    hay = (node.get('text') or '') + ' ' + (node.get('content-desc') or '')
    if not any(n and n in hay for n in needles):
        continue
    m = re.match(r'\[(\d+),(\d+)\]\[(\d+),(\d+)\]', node.get('bounds') or '')
    if not m:
        continue
    x1, y1, x2, y2 = map(int, m.groups())
    if x2 - x1 < 8 or y2 - y1 < 8:
        continue
    if W and (x1 >= W or y1 >= H or x2 <= 0 or y2 <= 0):
        continue
    out.append(clickable_centre(node) or ((x2 - x1) * (y2 - y1), (x1 + x2) // 2, (y1 + y2) // 2))

seen = set()
for area, x, y in sorted(out, reverse=True):
    if (x, y) in seen:
        continue
    seen.add((x, y))
    print(x, y, area)
