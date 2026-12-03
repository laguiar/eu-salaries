// Application entry point: state store, theme toggle, controls, inspector, and chart sync

import {
  formatEuro,
  formatPct,
  formatPliDelta,
  formatSignedInt,
  getActiveSortMetric,
  getEnabledMetrics,
  METRIC_INFO,
  createTooltip,
  escapeHtml,
} from "./format.js";
import { createRankingChart } from "./chart-ranking.js";
import { createMoversChart } from "./chart-movers.js";
import { createLandscapeChart } from "./chart-landscape.js";

const STORAGE_KEY = "color-scheme";

function initThemeToggle() {
  const btn = document.getElementById("theme-toggle");
  const meta = document.querySelector('meta[name="color-scheme"]');
  if (!btn || !meta) return;

  const darkMQ = window.matchMedia("(prefers-color-scheme: dark)");

  function getSystemScheme() {
    return darkMQ.matches ? "dark" : "light";
  }

  function getStoredScheme() {
    try {
      const val = localStorage.getItem(STORAGE_KEY);
      return val === "light" || val === "dark" ? val : null;
    } catch {
      return null;
    }
  }

  function applyMeta(scheme) {
    meta.content = scheme || "light dark";
  }

  btn.addEventListener("click", () => {
    const system = getSystemScheme();
    const current = getStoredScheme() || system;
    const target = current === "dark" ? "light" : "dark";

    // Two-state system-revert behavior per Modern Web Guidance:
    // if toggling back to match system preference, remove stored override so OS changes resume.
    if (target === system) {
      try {
        localStorage.removeItem(STORAGE_KEY);
      } catch {}
      applyMeta(null);
    } else {
      try {
        localStorage.setItem(STORAGE_KEY, target);
      } catch {}
      applyMeta(target);
    }
  });

  window.addEventListener("storage", (event) => {
    if (event.key === STORAGE_KEY) {
      applyMeta(getStoredScheme());
    }
  });
}

function updateLeadLedger(data, state) {
  const pid = state.profileId;
  const countries = data.countries;

  function spreadFor(metric) {
    let top = countries[0];
    let bot = countries[0];
    for (const c of countries) {
      if (c.profiles[pid][metric] > top.profiles[pid][metric]) top = c;
      if (c.profiles[pid][metric] < bot.profiles[pid][metric]) bot = c;
    }
    const ratio = top.profiles[pid][metric] / bot.profiles[pid][metric];
    return { ratio: `${ratio.toFixed(1)}×`, ends: `${top.name} vs. ${bot.name}` };
  }

  const g = spreadFor("gross");
  const n = spreadFor("net");
  const a = spreadFor("adjustedNet");

  document.getElementById("ledger-gross-gap").textContent = g.ratio;
  document.getElementById("ledger-gross-ends").textContent = g.ends;
  document.getElementById("ledger-net-gap").textContent = n.ratio;
  document.getElementById("ledger-net-ends").textContent = n.ends;
  document.getElementById("ledger-adj-gap").textContent = a.ratio;
  document.getElementById("ledger-adj-ends").textContent = a.ends;

  const profileDef = data.meta.profiles.find((p) => p.id === pid);
  const summaryEl = document.getElementById("lead-summary");
  if (pid === "single_100") {
    summaryEl.textContent = `Across the 27 EU member states, gross average pay spans a ${g.ratio} gap (${g.ends}). After income taxes, social contributions, and local living costs, that spread narrows to ${a.ratio}.`;
  } else if (profileDef.hasChildren) {
    summaryEl.textContent = `For a ${profileDef.label.toLowerCase()}, gross earnings span a ${g.ratio} gap (${g.ends}). After taxes, social contributions, family cash allowances, and local living costs, the purchasing-power spread narrows to ${a.ratio}.`;
  } else {
    summaryEl.textContent = `For a ${profileDef.label.toLowerCase()}, combined gross earnings span a ${g.ratio} gap (${g.ends}). After income taxes, social contributions, and local living costs, the purchasing-power spread narrows to ${a.ratio}.`;
  }
}

function updateDataTable(data, state) {
  const tbody = document.getElementById("data-table-body");
  const caption = document.getElementById("data-table-caption");
  if (!tbody) return;

  const activeMetric = getActiveSortMetric(state.enabled);
  const profileDef = data.meta.profiles.find((p) => p.id === state.profileId);
  const periodLabel = state.period === "monthly" ? "Monthly (€/mo)" : "Annual (€/yr)";

  if (caption) {
    caption.textContent = `${profileDef.label} · ${periodLabel} · Sorted by ${METRIC_INFO[activeMetric].label}`;
  }

  const sorted = [...data.countries].sort((a, b) => {
    const av = a.profiles[state.profileId][activeMetric];
    const bv = b.profiles[state.profileId][activeMetric];
    if (bv !== av) return bv - av;
    return a.name.localeCompare(b.name);
  });

  const rowsHtml = sorted
    .map((c, idx) => {
      const p = c.profiles[state.profileId];
      return `
        <tr>
          <td class="num">${idx + 1}</td>
          <th scope="row">
            <span class="tbl-country">
              <img class="tbl-flag" src="${escapeHtml(c.flag)}" alt="" width="20" height="13" loading="lazy">
              ${escapeHtml(c.name)}
            </span>
          </th>
          <td class="num ${activeMetric === "gross" ? "tbl-lead" : ""}">${escapeHtml(formatEuro(p.gross, state.period))}</td>
          <td class="num ${activeMetric === "net" ? "tbl-lead" : ""}">${escapeHtml(formatEuro(p.net, state.period))}</td>
          <td class="num">${c.priceLevelIndex.toFixed(1)}</td>
          <td class="num ${activeMetric === "adjustedNet" ? "tbl-lead" : ""}">${escapeHtml(formatEuro(p.adjustedNet, state.period))}</td>
          <td class="num">${escapeHtml(formatPct(p.effectiveDeductionPct))}</td>
        </tr>
      `;
    })
    .join("");

  const eu = data.euAverage;
  const eup = eu.profiles[state.profileId];
  const euRowHtml = `
    <tr class="tbl-eu-row">
      <td class="num">&mdash;</td>
      <th scope="row">
        <span class="tbl-country">
          <img class="tbl-flag" src="${escapeHtml(eu.flag)}" alt="" width="20" height="13" loading="lazy">
          ${escapeHtml(eu.name)}
        </span>
      </th>
      <td class="num">${escapeHtml(formatEuro(eup.gross, state.period))}</td>
      <td class="num">${escapeHtml(formatEuro(eup.net, state.period))}</td>
      <td class="num">${eu.priceLevelIndex.toFixed(1)}</td>
      <td class="num">${escapeHtml(formatEuro(eup.adjustedNet, state.period))}</td>
      <td class="num">${escapeHtml(formatPct(eup.effectiveDeductionPct))}</td>
    </tr>
  `;

  tbody.innerHTML = rowsHtml + euRowHtml;
}

function updateControlUI(data, state) {
  const enabledMetrics = getEnabledMetrics(state.enabled);
  const activeMetric = getActiveSortMetric(state.enabled);

  // Metric toggle buttons + aria-disabled on the final remaining active toggle
  document.querySelectorAll(".metric-toggle").forEach((btn) => {
    const key = btn.dataset.metric;
    const isOn = Boolean(state.enabled[key]);
    const isLocked = isOn && enabledMetrics.length === 1;
    btn.setAttribute("aria-pressed", String(isOn));
    if (isLocked) {
      btn.setAttribute("aria-disabled", "true");
    } else {
      btn.removeAttribute("aria-disabled");
    }
  });

  // Active ranking priority readout
  const sortEl = document.getElementById("sort-indicator");
  sortEl.dataset.activeMetric = activeMetric;
  sortEl.textContent = `Ranked by ${METRIC_INFO[activeMetric].label}`;

  // Profile select sync
  const profileSelect = document.getElementById("profile-select");
  if (profileSelect && profileSelect.value !== state.profileId) {
    profileSelect.value = state.profileId;
  }

  // Segmented buttons
  document.querySelectorAll("[data-period]").forEach((btn) => {
    btn.setAttribute("aria-pressed", String(btn.dataset.period === state.period));
  });
  document.querySelectorAll("[data-movers-mode]").forEach((btn) => {
    btn.setAttribute("aria-pressed", String(btn.dataset.moversMode === state.moversMode));
  });
  document.querySelectorAll("[data-landscape-mode]").forEach((btn) => {
    btn.setAttribute("aria-pressed", String(btn.dataset.landscapeMode === state.landscapeMode));
  });

  // Country select sync
  const select = document.getElementById("country-select");
  if (select && select.value !== (state.selectedCountry || "")) {
    select.value = state.selectedCountry || "";
  }
}

function updateInspector(data, state) {
  const panel = document.getElementById("country-inspector");
  if (!state.selectedCountry) {
    panel.hidden = true;
    return;
  }

  const country = data.countries.find((c) => c.code === state.selectedCountry);
  if (!country) {
    panel.hidden = true;
    return;
  }

  const p = country.profiles[state.profileId];
  const suffix = state.period === "monthly" ? "/mo" : "/yr";

  const flagImg = document.getElementById("inspector-flag");
  flagImg.src = country.flag;
  flagImg.alt = `Flag of ${country.name}`;
  document.getElementById("inspector-name").textContent = country.name;
  document.getElementById("inspector-meta").textContent = `${country.region} Europe · Price Level Index ${country.priceLevelIndex.toFixed(1)} (${formatPliDelta(country.priceLevelIndex)})`;

  const steps = [
    {
      label: "Gross salary",
      value: `${formatEuro(p.gross, state.period)}${suffix}`,
      cls: "",
      note: `Rank #${p.ranks.gross} of 27`,
    },
    {
      label: "Income tax",
      value: `−${formatEuro(p.incomeTax, state.period)}${suffix}`,
      cls: "wf-value--minus",
      note: `${formatPct((p.incomeTax / p.gross) * 100)} of gross`,
    },
    {
      label: "Social security",
      value: `−${formatEuro(p.socialSecurity, state.period)}${suffix}`,
      cls: "wf-value--minus",
      note: `${formatPct((p.socialSecurity / p.gross) * 100)} of gross`,
    },
  ];

  if (p.familyAllowances > 0) {
    steps.push({
      label: "Family allowances",
      value: `+${formatEuro(p.familyAllowances, state.period)}${suffix}`,
      cls: "wf-value--plus",
      note: `+${formatPct((p.familyAllowances / p.gross) * 100)} cash benefit`,
    });
  }

  steps.push(
    {
      label: "Net take-home",
      value: `${formatEuro(p.net, state.period)}${suffix}`,
      cls: "wf-value--net",
      note: `Rank #${p.ranks.net} (${formatPct(p.takeHomePct)} kept)`,
    },
    {
      label: "Price-adjusted net",
      value: `${formatEuro(p.adjustedNet, state.period)}${suffix}`,
      cls: "wf-value--adj",
      note: `Rank #${p.ranks.adjustedNet} (${formatSignedInt(p.rankShiftNetToAdjusted)} vs. Net)`,
    }
  );

  const wf = document.getElementById("inspector-waterfall");
  wf.innerHTML = steps
    .map(
      (s) => `
        <div class="wf-step">
          <span class="wf-label">${escapeHtml(s.label)}</span>
          <span class="wf-value ${s.cls}">${escapeHtml(s.value)}</span>
          <span class="wf-note">${escapeHtml(s.note)}</span>
        </div>
      `
    )
    .join("");

  panel.hidden = false;
}

async function init() {
  initThemeToggle();

  const errorBanner = document.getElementById("load-error");
  let data;
  try {
    const resp = await fetch("data/eu-salaries.json");
    if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
    data = await resp.json();
  } catch (err) {
    errorBanner.hidden = false;
    errorBanner.textContent =
      "Unable to load data/eu-salaries.json. If you opened index.html directly via file://, serve this directory with a local static server (for example: python3 -m http.server).";
    console.error("Failed to load Eurostat JSON:", err);
    return;
  }

  // Preload all 28 SVG flags into browser image cache so hover tooltips paint instantaneously
  const preloadedFlags = [data.euAverage.flag, ...data.countries.map((c) => c.flag)];
  preloadedFlags.forEach((src) => {
    const img = new Image();
    img.src = src;
  });

  // Populate spotlight country select alphabetically
  const select = document.getElementById("country-select");
  [...data.countries]
    .sort((a, b) => a.name.localeCompare(b.name))
    .forEach((c) => {
      const opt = document.createElement("option");
      opt.value = c.code;
      opt.textContent = c.name;
      select.appendChild(opt);
    });

  // Update footer timestamp
  const footerMeta = document.getElementById("footer-generated-at");
  if (footerMeta && data.meta?.sources?.salaries?.year) {
    footerMeta.textContent = `${data.meta.sources.salaries.year} salaries · ${data.meta.sources.priceLevels.year} price levels`;
  }

  // Application state — all 3 data points enabled by default (Req. 5)
  const state = {
    enabled: {
      gross: true,
      net: true,
      adjustedNet: true,
    },
    profileId: "single_100",
    period: "annual",
    selectedCountry: null,
    hoveredCountry: null,
    moversMode: "diverging",
    landscapeMode: "deduction",
  };

  const tooltip = createTooltip(document.getElementById("chart-tooltip"));

  let rankingChart;
  let moversChart;
  let landscapeChart;

  function syncHighlights() {
    rankingChart.updateHighlights(state);
    moversChart.updateHighlights(state);
    landscapeChart.updateHighlights(state);
  }

  function handleHoverCountry(code) {
    if (state.hoveredCountry === code) return;
    state.hoveredCountry = code;
    syncHighlights();
  }

  function handleSelectCountry(code, { scrollIfOffscreen = true } = {}) {
    state.selectedCountry = code || null;
    updateControlUI(data, state);
    updateInspector(data, state);
    syncHighlights();

    if (state.selectedCountry && scrollIfOffscreen) {
      const panel = document.getElementById("country-inspector");
      const rect = panel.getBoundingClientRect();
      if (rect.top < 110 || rect.bottom > window.innerHeight - 40) {
        const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
        panel.scrollIntoView({ behavior: reduced ? "auto" : "smooth", block: "nearest" });
      }
    }
  }

  const callbacks = {
    tooltip,
    onSelectCountry: handleSelectCountry,
    onHoverCountry: handleHoverCountry,
  };

  rankingChart = createRankingChart(document.getElementById("ranking-chart"), callbacks);
  moversChart = createMoversChart(document.getElementById("movers-chart"), callbacks);
  landscapeChart = createLandscapeChart(document.getElementById("landscape-chart"), callbacks);

  function renderAll(options = {}) {
    updateLeadLedger(data, state);
    updateControlUI(data, state);
    updateInspector(data, state);
    updateDataTable(data, state);
    rankingChart.update(data, state, options);
    moversChart.update(data, state, options);
    landscapeChart.update(data, state, options);
  }

  // Wire metric toggles (keep at least 1 metric active)
  document.querySelectorAll(".metric-toggle").forEach((btn) => {
    btn.addEventListener("click", () => {
      const key = btn.dataset.metric;
      const enabledCount = getEnabledMetrics(state.enabled).length;
      if (state.enabled[key] && enabledCount === 1) {
        return; // Locked — prevent empty chart
      }
      state.enabled[key] = !state.enabled[key];
      updateControlUI(data, state);
      updateDataTable(data, state);
      rankingChart.update(data, state);
    });
  });

  // Household profile switcher
  const profileSelectEl = document.getElementById("profile-select");
  if (profileSelectEl) {
    profileSelectEl.addEventListener("change", () => {
      const pid = profileSelectEl.value;
      if (state.profileId === pid) return;
      state.profileId = pid;
      renderAll();
    });
  }

  // Annual / Monthly switcher
  document.querySelectorAll("[data-period]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const next = btn.dataset.period;
      if (state.period === next) return;
      state.period = next;
      updateControlUI(data, state);
      updateInspector(data, state);
      updateDataTable(data, state);
      rankingChart.update(data, state);
      if (state.landscapeMode === "purchasing") {
        landscapeChart.update(data, state);
      }
    });
  });

  // Movers view toggle
  document.querySelectorAll("[data-movers-mode]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const next = btn.dataset.moversMode;
      if (state.moversMode === next) return;
      state.moversMode = next;
      updateControlUI(data, state);
      moversChart.update(data, state);
    });
  });

  // Landscape view toggle
  document.querySelectorAll("[data-landscape-mode]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const next = btn.dataset.landscapeMode;
      if (state.landscapeMode === next) return;
      state.landscapeMode = next;
      updateControlUI(data, state);
      landscapeChart.update(data, state);
    });
  });

  // Spotlight select & Inspector close
  select.addEventListener("change", () => {
    handleSelectCountry(select.value || null);
  });

  document.getElementById("inspector-close").addEventListener("click", () => {
    handleSelectCountry(null);
  });

  // Escape key clears pinned country selection
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && state.selectedCountry) {
      handleSelectCountry(null);
    }
  });

  // Initial render
  renderAll({ instant: true });

  // Debounced responsive redraw via ResizeObserver
  let resizeTimer = null;
  let lastWidth = Math.floor(document.getElementById("ranking-chart").getBoundingClientRect().width);
  const ro = new ResizeObserver((entries) => {
    const nextW = Math.floor(entries[0].contentRect.width);
    if (Math.abs(nextW - lastWidth) < 4) return;
    lastWidth = nextW;
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => {
      rankingChart.update(data, state, { instant: true });
      moversChart.update(data, state, { instant: true });
      landscapeChart.update(data, state, { instant: true });
    }, 120);
  });
  ro.observe(document.getElementById("ranking-chart"));
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", init);
} else {
  init();
}
