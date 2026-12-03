# EU Salaries (2025)

Interactive comparison of gross salary, net take-home pay, and price-adjusted purchasing power across all 27 European Union member states, built from official Eurostat datasets using static HTML, CSS, and D3.js.

## Data Sources & Methodology

All figures are pulled from the Eurostat Dissemination REST API and stored in [`data/eu-salaries.json`](data/eu-salaries.json).

| Dataset | Code | Year | Updated | Scope |
| --- | --- | --- | --- | --- |
| Annual net earnings | [`earn_nt_net`](https://ec.europa.eu/eurostat/databrowser/view/earn_nt_net/default/table?lang=en) | 2025 | 10 Nov 2026 | EU-27 + `EU27_2020`, EUR (`GRS`, `NET`, `TAX`, `SOC`, `FAM`) across 5 profiles: `P1_NCH_AW100` (baseline), `CPL_NCH_AW100_100`, `CPL_NCH_AW100_33`, `CPL_CH2_AW100`, `CPL_CH2_AW100_100` |
| Price level indices | [`prc_ppp_ind`](https://ec.europa.eu/eurostat/databrowser/view/prc_ppp_ind/default/table?lang=en) | 2024 | 10 Jul 2025 | EU-27 + `EU27_2020`, `PLI_EU27_2020` (`EU-27 = 100`), category `A01` (*Actual individual consumption*) |

- **Year pairing:** Eurostat has not yet published 2025 price level indices, so 2025 earnings are adjusted with the latest official 2024 `A01` price levels (covering food, housing and rent, utilities, transport, health, education, and consumer services).
- **Price-adjusted net:** $\text{Adjusted Net} = \text{Net} \div (\text{PLI}_{A01} / 100)$, expressing take-home pay in EU-27 average-price euros.
- **Effective deduction rate:** $(\text{Gross} - \text{Net}) \div \text{Gross} \times 100$. For household profiles with children, statutory family cash allowances (`FAM`) are included in net earnings and reduce the effective deduction rate.

## Local Preview

Serve the repository root with any static HTTP server:

```bash
python3 -m http.server 8000
```

Open `http://localhost:8000`.

## Updating the Dataset

When Eurostat releases newer annual earnings or price level indices, update `SALARY_YEAR` or `PRICE_LEVEL_YEAR` in [`scripts/fetch-eurostat.py`](scripts/fetch-eurostat.py) and run:

```bash
python3 scripts/fetch-eurostat.py
```

## Credits & Licenses

- **Data:** [Eurostat](https://ec.europa.eu/eurostat) (`earn_nt_net`, `prc_ppp_ind`).
- **Flags (`assets/flags/`):** Official national SVG flags for all 27 EU member states and the EU (Public Domain, via Wikimedia Commons / [`hampusborgos/country-flags`](https://github.com/hampusborgos/country-flags); Eurostat code `EL` mapped to ISO `gr`).
- **Charting (`assets/vendor/d3.v7.min.js`):** [D3.js v7.9.0](https://d3js.org/) (BSD-3-Clause).
