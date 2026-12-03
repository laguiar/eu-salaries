#!/usr/bin/env python3
"""
Fetch official EU-27 salary and price-level data from Eurostat's Dissemination API
and generate the formatted JSON asset at data/eu-salaries.json.

Sources:
  - Salaries (2025): Eurostat `earn_nt_net` (Annual net earnings, EUR)
  - Price levels (2024): Eurostat `prc_ppp_ind` (PLI_EU27_2020, A01 Actual individual consumption)

Usage:
  python3 scripts/fetch-eurostat.py
"""

from __future__ import annotations

import json
import urllib.request
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT_PATH = ROOT / "data" / "eu-salaries.json"

SALARY_YEAR = 2025
PRICE_LEVEL_YEAR = 2024

COUNTRIES = [
    ("AT", "at", "Austria", "Western"),
    ("BE", "be", "Belgium", "Western"),
    ("BG", "bg", "Bulgaria", "Central & Eastern"),
    ("HR", "hr", "Croatia", "Central & Eastern"),
    ("CY", "cy", "Cyprus", "Southern"),
    ("CZ", "cz", "Czechia", "Central & Eastern"),
    ("DK", "dk", "Denmark", "Northern"),
    ("EE", "ee", "Estonia", "Northern"),
    ("FI", "fi", "Finland", "Northern"),
    ("FR", "fr", "France", "Western"),
    ("DE", "de", "Germany", "Western"),
    ("EL", "gr", "Greece", "Southern"),
    ("HU", "hu", "Hungary", "Central & Eastern"),
    ("IE", "ie", "Ireland", "Western"),
    ("IT", "it", "Italy", "Southern"),
    ("LV", "lv", "Latvia", "Northern"),
    ("LT", "lt", "Lithuania", "Northern"),
    ("LU", "lu", "Luxembourg", "Western"),
    ("MT", "mt", "Malta", "Southern"),
    ("NL", "nl", "Netherlands", "Western"),
    ("PL", "pl", "Poland", "Central & Eastern"),
    ("PT", "pt", "Portugal", "Southern"),
    ("RO", "ro", "Romania", "Central & Eastern"),
    ("SK", "sk", "Slovakia", "Central & Eastern"),
    ("SI", "si", "Slovenia", "Central & Eastern"),
    ("ES", "es", "Spain", "Southern"),
    ("SE", "se", "Sweden", "Northern"),
]

PROFILES = [
    {
        "id": "single_100",
        "ecase": "P1_NCH_AW100",
        "group": "Single",
        "label": "Single, no children (100% avg wage)",
        "shortLabel": "Single (baseline)",
        "hasChildren": False,
        "description": "Single person without children earning 100% of the average wage (baseline).",
        "isDefault": True,
    },
    {
        "id": "couple_nch_100_100",
        "ecase": "CPL_NCH_AW100_100",
        "group": "Couple, no children",
        "label": "Couple, no children (2 earners: 100% + 100%)",
        "shortLabel": "Couple, no kids (100% + 100%)",
        "hasChildren": False,
        "description": "Two-earner couple without children where both partners earn 100% of the average wage.",
        "isDefault": False,
    },
    {
        "id": "couple_nch_100_33",
        "ecase": "CPL_NCH_AW100_33",
        "group": "Couple, no children",
        "label": "Couple, no children (2 earners: 100% + 33%)",
        "shortLabel": "Couple, no kids (100% + 33%)",
        "hasChildren": False,
        "description": "Two-earner couple without children where one partner earns 100% and the other 33% of the average wage.",
        "isDefault": False,
    },
    {
        "id": "couple_2ch_1earner",
        "ecase": "CPL_CH2_AW100",
        "group": "Couple, 2 children",
        "label": "Couple, 2 children (1 earner: 100%)",
        "shortLabel": "Couple + 2 kids (1 earner)",
        "hasChildren": True,
        "description": "One-earner couple with two children earning 100% of the average wage, including statutory family allowances.",
        "isDefault": False,
    },
    {
        "id": "couple_2ch_2earners",
        "ecase": "CPL_CH2_AW100_100",
        "group": "Couple, 2 children",
        "label": "Couple, 2 children (2 earners: 100% + 100%)",
        "shortLabel": "Couple + 2 kids (2 earners)",
        "hasChildren": True,
        "description": "Two-earner couple with two children where both partners earn 100% of the average wage, including family allowances.",
        "isDefault": False,
    },
]


def fetch_json(url: str) -> dict:
    req = urllib.request.Request(
        url,
        headers={"User-Agent": "eu-salaries-static-site/1.0 (+https://ec.europa.eu/eurostat)"},
    )
    with urllib.request.urlopen(req, timeout=30) as resp:
        return json.loads(resp.read().decode("utf-8"))


def make_jsonstat_getter(dataset: dict):
    dims = dataset["id"]
    sizes = dataset["size"]
    strides = []
    product = 1
    for size in reversed(sizes):
        strides.append(product)
        product *= size
    strides.reverse()
    values = dataset["value"]

    def get(**coords: str) -> float | None:
        idx = 0
        for dim_name, category_code in coords.items():
            dim_pos = dims.index(dim_name)
            cat_idx = dataset["dimension"][dim_name]["category"]["index"][category_code]
            idx += cat_idx * strides[dim_pos]
        val = values.get(str(idx))
        return float(val) if val is not None else None

    return get


def compute_ranks(items: list[dict], profile_id: str, metric: str) -> dict[str, int]:
    ordered = sorted(
        items,
        key=lambda item: (-item["profiles"][profile_id][metric], item["name"]),
    )
    return {item["code"]: rank + 1 for rank, item in enumerate(ordered)}


def main() -> None:
    ecase_params = "&".join(f"ecase={p['ecase']}" for p in PROFILES)
    estruct_params = "&".join(f"estruct={s}" for s in ("GRS", "NET", "TAX", "SOC", "FAM"))

    sal_url = (
        "https://ec.europa.eu/eurostat/api/dissemination/statistics/1.0/data/earn_nt_net"
        f"?format=JSON&lang=EN&time={SALARY_YEAR}&currency=EUR&{estruct_params}&{ecase_params}"
    )
    pli_url = (
        "https://ec.europa.eu/eurostat/api/dissemination/statistics/1.0/data/prc_ppp_ind"
        f"?format=JSON&lang=EN&time={PRICE_LEVEL_YEAR}&na_item=PLI_EU27_2020&ppp_cat=A01"
    )

    print(f"Fetching Eurostat earn_nt_net ({SALARY_YEAR})...")
    sal_data = fetch_json(sal_url)
    print(f"Fetching Eurostat prc_ppp_ind ({PRICE_LEVEL_YEAR})...")
    pli_data = fetch_json(pli_url)

    get_sal = make_jsonstat_getter(sal_data)
    get_pli = make_jsonstat_getter(pli_data)

    def build_profile_metrics(geo_code: str, pli: float, ecase: str) -> dict:
        gross = get_sal(ecase=ecase, estruct="GRS", geo=geo_code)
        net = get_sal(ecase=ecase, estruct="NET", geo=geo_code)
        tax = get_sal(ecase=ecase, estruct="TAX", geo=geo_code)
        soc = get_sal(ecase=ecase, estruct="SOC", geo=geo_code)
        fam = get_sal(ecase=ecase, estruct="FAM", geo=geo_code)

        if gross is None or net is None:
            raise ValueError(f"Missing Eurostat salary value for {geo_code} ({ecase})")

        tax = 0.0 if tax is None else tax
        soc = 0.0 if soc is None else soc
        fam = 0.0 if fam is None else fam

        adjusted_net = net / (pli / 100.0)
        # Net effective deduction rate: share of gross not retained in net (negative if family allowances exceed tax+soc)
        effective_deduction_pct = ((gross - net) / gross) * 100.0
        take_home_pct = (net / gross) * 100.0

        return {
            "gross": round(gross, 2),
            "net": round(net, 2),
            "adjustedNet": round(adjusted_net, 2),
            "incomeTax": round(tax, 2),
            "socialSecurity": round(soc, 2),
            "familyAllowances": round(fam, 2),
            "effectiveDeductionPct": round(effective_deduction_pct, 1),
            "takeHomePct": round(take_home_pct, 1),
        }

    # Build EU-27 average benchmark
    eu_pli = get_pli(geo="EU27_2020") or 100.0
    eu_average = {
        "code": "EU27_2020",
        "iso2": "eu",
        "name": "EU-27 Average",
        "flag": "assets/flags/eu.svg",
        "priceLevelIndex": round(eu_pli, 1),
        "profiles": {
            p["id"]: build_profile_metrics("EU27_2020", eu_pli, p["ecase"])
            for p in PROFILES
        },
    }

    # Build all 27 member states
    countries = []
    for code, iso2, name, region in COUNTRIES:
        pli = get_pli(geo=code)
        if pli is None:
            raise ValueError(f"Missing Eurostat PLI value for {code}")

        entry = {
            "code": code,
            "iso2": iso2,
            "name": name,
            "region": region,
            "flag": f"assets/flags/{iso2}.svg",
            "priceLevelIndex": round(pli, 1),
            "profiles": {
                p["id"]: build_profile_metrics(code, pli, p["ecase"])
                for p in PROFILES
            },
        }
        countries.append(entry)

    # Compute ranks & rank shifts per profile
    for p in PROFILES:
        pid = p["id"]
        gross_ranks = compute_ranks(countries, pid, "gross")
        net_ranks = compute_ranks(countries, pid, "net")
        adj_ranks = compute_ranks(countries, pid, "adjustedNet")

        for c in countries:
            code = c["code"]
            g_r = gross_ranks[code]
            n_r = net_ranks[code]
            a_r = adj_ranks[code]
            c["profiles"][pid]["ranks"] = {
                "gross": g_r,
                "net": n_r,
                "adjustedNet": a_r,
            }
            # Positive value = moved UP in ranking (better rank number)
            c["profiles"][pid]["rankShiftGrossToNet"] = g_r - n_r
            c["profiles"][pid]["rankShiftNetToAdjusted"] = n_r - a_r
            c["profiles"][pid]["rankShiftGrossToAdjusted"] = g_r - a_r

    # Default ordering in JSON: baseline adjustedNet rank ascending
    countries.sort(key=lambda c: c["profiles"]["single_100"]["ranks"]["adjustedNet"])

    payload = {
        "meta": {
            "title": "Average Salaries Across All 27 EU Countries",
            "generatedAt": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
            "sources": {
                "salaries": {
                    "provider": "Eurostat",
                    "dataset": "earn_nt_net",
                    "title": "Annual net earnings",
                    "year": SALARY_YEAR,
                    "updated": sal_data.get("updated"),
                    "currency": "EUR",
                    "url": "https://ec.europa.eu/eurostat/databrowser/view/earn_nt_net/default/table?lang=en",
                },
                "priceLevels": {
                    "provider": "Eurostat",
                    "dataset": "prc_ppp_ind",
                    "title": "Purchasing power parities (PPPs), price level indices and real expenditures for ESA 2010 aggregates",
                    "year": PRICE_LEVEL_YEAR,
                    "updated": pli_data.get("updated"),
                    "indicator": "PLI_EU27_2020",
                    "category": "A01",
                    "categoryLabel": "Actual individual consumption (EU-27 = 100)",
                    "note": "2025 price level indices have not yet been published by Eurostat; 2024 is the latest official release.",
                    "url": "https://ec.europa.eu/eurostat/databrowser/view/prc_ppp_ind/default/table?lang=en",
                },
            },
            "methodology": {
                "priceAdjustmentFormula": "adjustedNet = net / (priceLevelIndex / 100)",
                "priceBasketSummary": "Covers household actual individual consumption: food, housing and rent, electricity, gas and water, transport, health, education, and services, weighted by national consumption.",
                "rankingPriority": ["adjustedNet", "net", "gross"],
            },
            "profiles": PROFILES,
        },
        "euAverage": eu_average,
        "countries": countries,
    }

    OUT_PATH.parent.mkdir(parents=True, exist_ok=True)
    OUT_PATH.write_text(json.dumps(payload, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")

    # Sanity verification for baseline profile
    by_code = {c["code"]: c for c in countries}
    lu = by_code["LU"]["profiles"]["single_100"]
    ro = by_code["RO"]["profiles"]["single_100"]
    pl = by_code["PL"]["profiles"]["single_100"]
    bg = by_code["BG"]["profiles"]["single_100"]
    ee = by_code["EE"]["profiles"]["single_100"]
    print(f"\nWrote {OUT_PATH} ({len(countries)} EU countries + EU-27 average).")
    print(f"Baseline verification (single_100):")
    print(f"  LU net: €{lu['net']:,.2f} | adj: €{lu['adjustedNet']:,.2f}")
    print(f"  RO net: €{ro['net']:,.2f} | adj: €{ro['adjustedNet']:,.2f}")
    print(f"  Rank shifts (Net -> Price-Adjusted): PL {pl['rankShiftNetToAdjusted']:+d}, BG {bg['rankShiftNetToAdjusted']:+d}, EE {ee['rankShiftNetToAdjusted']:+d}")


if __name__ == "__main__":
    main()
