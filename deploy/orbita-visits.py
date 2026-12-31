#!/usr/bin/env python3
"""Print anonymous Orbita web visit counts. Usage: orbita-visits [--tests]"""
import collections
import glob
import gzip
import json
import sys

include_tests = "--tests" in sys.argv[1:]
daily = collections.Counter()
totals = collections.Counter()
tests = 0

for filename in sorted(glob.glob("/var/log/nginx/orbita-visits.log*")):
    opener = gzip.open if filename.endswith(".gz") else open
    with opener(filename, "rt", encoding="utf-8", errors="replace") as handle:
        for line in handle:
            try:
                row = json.loads(line)
                platform, mode = row["platform"], row["mode"]
                day = row["time"][:10]
            except (ValueError, KeyError, TypeError):
                continue
            if row.get("kind") != "visit":
                tests += 1
                if not include_tests:
                    continue
            daily[(day, platform, mode)] += 1
            totals[(platform, mode)] += 1

print("Орбита: открытия веб-версии (не уникальные пользователи)")
print(f"{'Дата':<12} {'Платформа':<12} {'Режим':<12} {'Открытия':>8}")
for (day, platform, mode), count in sorted(daily.items()):
    print(f"{day:<12} {platform:<12} {mode:<12} {count:>8}")
print("Итого:")
for platform in ("ios", "android", "desktop"):
    browser = totals[(platform, "browser")]
    standalone = totals[(platform, "standalone")]
    print(f"  {platform:<8} всего {browser + standalone:>6}   браузер {browser:>6}   с экрана Домой {standalone:>6}")
print(f"  все платформы: {sum(totals.values())}")
if tests and not include_tests:
    print(f"Тестовые запросы и боты исключены: {tests}")
