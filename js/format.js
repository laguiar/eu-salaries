// Shared formatting, priority ranking logic, reduced-motion timing, and viewport-aware tooltip

export const METRIC_PRIORITY = ["adjustedNet", "net", "gross"];
export const METRIC_ORDER = ["gross", "net", "adjustedNet"];

export const METRIC_INFO = {
  gross: {
    key: "gross",
    label: "Gross salary",
    shortLabel: "Gross",
    colorVar: "var(--series-gross-stroke)",
    fillVar: "var(--series-gross-fill)",
  },
  net: {
    key: "net",
    label: "Net salary",
    shortLabel: "Net",
    colorVar: "var(--series-net)",
    fillVar: "var(--series-net)",
  },
  adjustedNet: {
    key: "adjustedNet",
    label: "Price-Adjusted Net",
    shortLabel: "Price-Adjusted",
    colorVar: "var(--series-adj)",
    fillVar: "var(--series-adj)",
  },
};

const euroIntFmt = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "EUR",
  maximumFractionDigits: 0,
});

const pctFmt = new Intl.NumberFormat("en-US", {
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
});

export function periodFactor(period) {
  return period === "monthly" ? 1 / 12 : 1;
}

export function scaleAmount(value, period) {
  return value * periodFactor(period);
}

export function formatEuro(value, period = "annual", withSuffix = false) {
  const scaled = scaleAmount(value, period);
  const formatted = euroIntFmt.format(Math.round(scaled));
  if (!withSuffix) return formatted;
  return period === "monthly" ? `${formatted}/mo` : `${formatted}/yr`;
}

export function formatAxisEuro(value, period = "annual") {
  if (value === 0) return "€0";
  if (period === "monthly") {
    if (value >= 1000) {
      const k = value / 1000;
      return `€${Number.isInteger(k) ? k : k.toFixed(1)}k`;
    }
    return `€${Math.round(value)}`;
  }
  const k = value / 1000;
  return `€${Number.isInteger(k) ? k : k.toFixed(1)}k`;
}

export function formatPct(val) {
  return `${pctFmt.format(val)}%`;
}

export function formatSignedInt(val) {
  if (val > 0) return `+${val}`;
  if (val < 0) return `−${Math.abs(val)}`;
  return "0";
}

export function formatPliDelta(pli) {
  const diff = pli - 100;
  if (Math.abs(diff) < 0.05) return "at EU-27 average";
  const sign = diff > 0 ? "+" : "−";
  return `${sign}${Math.abs(diff).toFixed(1)}% vs. EU-27`;
}

/**
 * Strict priority auto-sort rule:
 * Always rank by the furthest enabled stage: Price-Adjusted Net > Net > Gross.
 */
export function getActiveSortMetric(enabled) {
  for (const key of METRIC_PRIORITY) {
    if (enabled[key]) return key;
  }
  return "adjustedNet";
}

export function getEnabledMetrics(enabled) {
  return METRIC_ORDER.filter((key) => Boolean(enabled[key]));
}

export function getDuration(ms = 650) {
  if (typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
    return 0;
  }
  return ms;
}

export function escapeHtml(str) {
  return String(str)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

/**
 * Shared floating tooltip controller with viewport-edge collision flipping.
 */
export function createTooltip(el) {
  function position(event) {
    if (!event) return;
    const pad = 14;
    const offset = 16;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const rect = el.getBoundingClientRect();

    let x = event.clientX + offset;
    let y = event.clientY + offset;

    if (x + rect.width + pad > vw) {
      x = Math.max(pad, event.clientX - rect.width - offset);
    }
    if (y + rect.height + pad > vh) {
      y = Math.max(pad, event.clientY - rect.height - offset);
    }

    el.style.transform = `translate3d(${Math.round(x)}px, ${Math.round(y)}px, 0)`;
  }

  function show(html, event) {
    el.innerHTML = html;
    el.hidden = false;
    position(event);
  }

  function move(event) {
    if (!el.hidden) position(event);
  }

  function hide() {
    el.hidden = true;
  }

  return { show, move, hide };
}

export function buildCountryTooltipHtml(country, profileId, period) {
  const m = country.profiles[profileId];
  const suffix = period === "monthly" ? "/mo" : "/yr";
  const shift = m.rankShiftNetToAdjusted;
  const shiftStr =
    shift > 0
      ? `<span style="color:var(--up-dark)">&uarr; +${shift} vs. Net</span>`
      : shift < 0
      ? `<span style="color:var(--down-dark)">&darr; &minus;${Math.abs(shift)} vs. Net</span>`
      : `<span>No rank change</span>`;

  const famRow =
    m.familyAllowances > 0
      ? `<span class="tt-k">Family allowances</span><span class="tt-v" style="color:var(--up-dark)">+${formatEuro(m.familyAllowances, period)}${suffix}</span>`
      : "";

  return `
    <div class="tt-head">
      <img class="tt-flag" src="${escapeHtml(country.flag)}" alt="" width="24" height="16">
      <div>
        <div class="tt-title">${escapeHtml(country.name)}</div>
        <div class="tt-sub">${escapeHtml(country.region)} Europe &middot; Price Index ${country.priceLevelIndex.toFixed(1)} (${formatPliDelta(country.priceLevelIndex)})</div>
      </div>
    </div>
    <div class="tt-grid">
      <span class="tt-k"><span class="swatch swatch--gross"></span>Gross (#${m.ranks.gross})</span>
      <span class="tt-v">${formatEuro(m.gross, period)}${suffix}</span>

      <span class="tt-k"><span class="swatch swatch--net"></span>Net (#${m.ranks.net})</span>
      <span class="tt-v">${formatEuro(m.net, period)}${suffix}</span>

      <span class="tt-k"><span class="swatch swatch--adjusted"></span>Price-adjusted (#${m.ranks.adjustedNet})</span>
      <span class="tt-v">${formatEuro(m.adjustedNet, period)}${suffix}</span>

      <div class="tt-divider"></div>

      <span class="tt-k">Effective deduction</span>
      <span class="tt-v">${formatPct(m.effectiveDeductionPct)}</span>
      ${famRow}
      <span class="tt-k">Cost-of-living shift</span>
      <span class="tt-v">${shiftStr}</span>
    </div>
    <div class="tt-foot">Click row to pin full tax &amp; price waterfall</div>
  `;
}
