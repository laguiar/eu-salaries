// Hero 27-Country Animated Horizontal Bar Ranking Chart (D3 v7)

import {
  formatEuro,
  formatAxisEuro,
  scaleAmount,
  getActiveSortMetric,
  getEnabledMetrics,
  getDuration,
  METRIC_INFO,
  buildCountryTooltipHtml,
} from "./format.js";

const ROW_HEIGHT = 46;
const FLAG_W = 24;
const FLAG_H = 16;

function computeSlotGeometry(enabledMetrics, activeMetric) {
  const count = enabledMetrics.length;
  const slots = {
    gross: { y: 18, h: 0, visible: false, opacity: 0, isLeading: false },
    net: { y: 18, h: 0, visible: false, opacity: 0, isLeading: false },
    adjustedNet: { y: 18, h: 0, visible: false, opacity: 0, isLeading: false },
  };

  const supportOpacity = (key) => (key === "gross" ? 0.42 : 0.34);

  if (count === 3) {
    slots.gross = { y: 7, h: 6.5, visible: true, opacity: supportOpacity("gross"), isLeading: false };
    slots.net = { y: 15.5, h: 7, visible: true, opacity: supportOpacity("net"), isLeading: false };
    slots.adjustedNet = { y: 25, h: 13, visible: true, opacity: 1, isLeading: true };
  } else if (count === 2) {
    const [first, second] = enabledMetrics;
    const firstLeads = first === activeMetric;
    slots[first] = {
      y: firstLeads ? 9.5 : 10,
      h: firstLeads ? 15 : 8,
      visible: true,
      opacity: firstLeads ? 1 : supportOpacity(first),
      isLeading: firstLeads,
    };
    slots[second] = {
      y: firstLeads ? 27 : 20.5,
      h: firstLeads ? 8 : 15,
      visible: true,
      opacity: firstLeads ? supportOpacity(second) : 1,
      isLeading: !firstLeads,
    };
  } else if (count === 1) {
    const solo = enabledMetrics[0];
    slots[solo] = { y: 12.5, h: 21, visible: true, opacity: 1, isLeading: true };
  }

  return slots;
}

export function createRankingChart(containerEl, { tooltip, onSelectCountry, onHoverCountry }) {
  const d3 = window.d3;
  const svg = d3
    .select(containerEl)
    .append("svg")
    .attr("class", "ranking-svg")
    .attr("aria-label", "EU-27 salary ranking bar chart");

  const defs = svg.append("defs");
  const rootG = svg.append("g").attr("class", "ranking-root");
  const gridG = rootG.append("g").attr("class", "grid-layer");
  const axisTopG = rootG.append("g").attr("class", "axis axis--top");
  const axisBottomG = rootG.append("g").attr("class", "axis axis--bottom");
  const rowsG = rootG.append("g").attr("class", "rows-layer");
  const euG = rootG.append("g").attr("class", "eu-avg-layer").style("pointer-events", "none");

  euG.append("line").attr("class", "eu-avg-line");
  const euPillG = euG.append("g").attr("class", "eu-avg-pill");
  euPillG.append("rect").attr("class", "eu-avg-pill-bg").attr("rx", 4);
  euPillG.append("text").attr("class", "eu-avg-label").attr("text-anchor", "middle");

  let initialized = false;
  let lastDataRef = null;

  function ensureFlagClips(countries) {
    if (lastDataRef === countries) return;
    lastDataRef = countries;

    defs
      .selectAll("clipPath.flag-clip")
      .data(countries, (d) => d.code)
      .join("clipPath")
      .attr("class", "flag-clip")
      .attr("id", (d) => `rank-flag-clip-${d.code}`)
      .append("rect")
      .attr("width", FLAG_W)
      .attr("height", FLAG_H)
      .attr("rx", 2)
      .attr("ry", 2);
  }

  function update(data, state, options = {}) {
    const { instant = false } = options;
    const width = Math.max(300, Math.floor(containerEl.getBoundingClientRect().width || 960));
    const isNarrow = width < 540;
    const isMedium = width >= 540 && width < 760;

    const margin = isNarrow
      ? { top: 48, right: 70, bottom: 28, left: 124 }
      : isMedium
      ? { top: 48, right: 126, bottom: 30, left: 164 }
      : { top: 48, right: 152, bottom: 30, left: 196 };

    const innerW = Math.max(100, width - margin.left - margin.right);
    const innerH = data.countries.length * ROW_HEIGHT;
    const totalH = innerH + margin.top + margin.bottom;

    svg.attr("viewBox", `0 0 ${width} ${totalH}`).attr("width", width).attr("height", totalH);
    rootG.attr("transform", `translate(${margin.left}, ${margin.top})`);

    ensureFlagClips(data.countries);

    const enabledMetrics = getEnabledMetrics(state.enabled);
    const activeMetric = getActiveSortMetric(state.enabled);
    const slots = computeSlotGeometry(enabledMetrics, activeMetric);
    const duration = instant || !initialized ? 0 : getDuration(650);
    const ease = d3.easeCubicOut;

    // Strict priority auto-sort: Price-Adjusted Net > Net > Gross
    const sorted = [...data.countries].sort((a, b) => {
      const av = a.profiles[state.profileId][activeMetric];
      const bv = b.profiles[state.profileId][activeMetric];
      if (bv !== av) return bv - av;
      return a.name.localeCompare(b.name);
    });

    // Compute X domain across all currently enabled metrics + EU average
    let maxVal = 0;
    for (const c of sorted) {
      const p = c.profiles[state.profileId];
      for (const m of enabledMetrics) {
        const v = scaleAmount(p[m], state.period);
        if (v > maxVal) maxVal = v;
      }
    }
    const euProfile = data.euAverage.profiles[state.profileId];
    for (const m of enabledMetrics) {
      const v = scaleAmount(euProfile[m], state.period);
      if (v > maxVal) maxVal = v;
    }

    const tickCount = Math.max(2, Math.min(6, Math.floor(innerW / 64)));
    const x = d3
      .scaleLinear()
      .domain([0, maxVal * 1.05])
      .nice(tickCount)
      .range([0, innerW]);

    const ticks = x.ticks(tickCount);

    // Vertical gridlines
    gridG
      .selectAll("line.grid-line")
      .data(ticks, (d) => d)
      .join(
        (enter) => {
          const line = enter
            .append("line")
            .attr("class", "grid-line")
            .attr("x1", (d) => x(d))
            .attr("x2", (d) => x(d))
            .attr("y1", 0)
            .attr("y2", innerH);
          if (duration > 0) {
            line.attr("opacity", 0).transition().duration(duration).ease(ease).attr("opacity", 1);
          } else {
            line.attr("opacity", 1);
          }
          return line;
        },
        (upd) => {
          if (duration === 0) {
            return upd
              .interrupt()
              .attr("x1", (d) => x(d))
              .attr("x2", (d) => x(d))
              .attr("y2", innerH)
              .attr("opacity", 1);
          }
          return upd
            .transition()
            .duration(duration)
            .ease(ease)
            .attr("x1", (d) => x(d))
            .attr("x2", (d) => x(d))
            .attr("y2", innerH)
            .attr("opacity", 1);
        },
        (exit) =>
          duration === 0
            ? exit.remove()
            : exit.transition().duration(duration * 0.6).attr("opacity", 0).remove()
      );

    // Top & bottom X-axes
    const xAxisTop = d3
      .axisTop(x)
      .tickValues(ticks)
      .tickSize(0)
      .tickPadding(8)
      .tickFormat((d) => formatAxisEuro(d, state.period));

    const xAxisBottom = d3
      .axisBottom(x)
      .tickValues(ticks)
      .tickSize(0)
      .tickPadding(10)
      .tickFormat((d) => formatAxisEuro(d, state.period));

    if (duration === 0) {
      axisTopG.interrupt().call(xAxisTop).call((g) => {
        g.select(".domain").remove();
        g.selectAll(".tick").attr("opacity", 1);
      });
      axisBottomG
        .interrupt()
        .attr("transform", `translate(0, ${innerH})`)
        .call(xAxisBottom)
        .call((g) => {
          g.select(".domain").remove();
          g.selectAll(".tick").attr("opacity", 1);
        });
    } else {
      axisTopG
        .transition()
        .duration(duration)
        .ease(ease)
        .call(xAxisTop)
        .call((g) => g.select(".domain").remove());

      axisBottomG
        .attr("transform", `translate(0, ${innerH})`)
        .transition()
        .duration(duration)
        .ease(ease)
        .call(xAxisBottom)
        .call((g) => g.select(".domain").remove());
    }

    // EU-27 Average vertical reference line (tracks active ranking metric)
    const euActiveVal = scaleAmount(euProfile[activeMetric], state.period);
    const euX = x(euActiveVal);
    const euLabelText = `EU-27 avg ${formatEuro(euProfile[activeMetric], state.period)}`;

    euG
      .transition()
      .duration(duration)
      .ease(ease)
      .attr("transform", `translate(${euX}, 0)`);

    euG.select(".eu-avg-line").attr("y1", -4).attr("y2", innerH + 4);

    // Keep EU pill inside horizontal bounds
    const pillW = Math.max(106, euLabelText.length * 6.9 + 14);
    const clampedPillOffset = Math.max(
      pillW / 2 - euX,
      Math.min(innerW - pillW / 2 - euX, 0)
    );

    euPillG
      .transition()
      .duration(duration)
      .ease(ease)
      .attr("transform", `translate(${clampedPillOffset}, -31)`);

    euPillG
      .select(".eu-avg-pill-bg")
      .attr("x", -pillW / 2)
      .attr("y", -11)
      .attr("width", pillW)
      .attr("height", 20)
      .style("fill", "var(--surface-subtle)")
      .style("stroke", "var(--rule-strong)")
      .style("stroke-width", 1);

    euPillG.select(".eu-avg-label").attr("y", 2.5).text(euLabelText);

    // Determine whether rank-shift badge applies
    const showShift =
      !isNarrow &&
      (activeMetric === "adjustedNet" || (activeMetric === "net" && state.enabled.gross));

    // Bind 27 country rows by immutable geo code
    const rows = rowsG.selectAll("g.country-row").data(sorted, (d) => d.code);

    const rowsEnter = rows
      .enter()
      .append("g")
      .attr("class", "country-row")
      .attr("tabindex", 0)
      .attr("role", "button")
      .attr("transform", (_, i) => `translate(0, ${i * ROW_HEIGHT})`);

    rowsEnter
      .append("rect")
      .attr("class", "row-bg")
      .attr("rx", 6)
      .attr("y", 1)
      .attr("height", ROW_HEIGHT - 2);

    rowsEnter
      .append("line")
      .attr("class", "row-sep")
      .attr("y1", ROW_HEIGHT)
      .attr("y2", ROW_HEIGHT)
      .style("stroke", "var(--gridline)")
      .style("stroke-width", 0.75);

    rowsEnter
      .append("text")
      .attr("class", "row-rank")
      .attr("y", ROW_HEIGHT / 2 + 4)
      .attr("text-anchor", "end");

    const flagG = rowsEnter.append("g").attr("class", "flag-group");
    flagG
      .append("image")
      .attr("class", "flag-img")
      .attr("href", (d) => d.flag)
      .attr("width", FLAG_W)
      .attr("height", FLAG_H)
      .attr("preserveAspectRatio", "xMidYMid slice")
      .attr("clip-path", (d) => `url(#rank-flag-clip-${d.code})`);
    flagG
      .append("rect")
      .attr("class", "flag-frame")
      .attr("width", FLAG_W)
      .attr("height", FLAG_H)
      .attr("rx", 2)
      .attr("ry", 2);

    rowsEnter
      .append("text")
      .attr("class", "row-name")
      .attr("y", ROW_HEIGHT / 2 + 4.5);

    // 3 Sub-bars: Gross (outlined), Net (solid cobalt), Price-Adjusted Net (solid terracotta + diamond)
    rowsEnter
      .append("rect")
      .attr("class", "bar bar--gross")
      .attr("x", 0)
      .attr("rx", 2)
      .attr("width", 0)
      .style("fill", "var(--series-gross-fill)")
      .style("stroke", "var(--series-gross-stroke)")
      .style("stroke-width", 1);

    rowsEnter
      .append("rect")
      .attr("class", "bar bar--net")
      .attr("x", 0)
      .attr("rx", 2)
      .attr("width", 0)
      .style("fill", "var(--series-net)");

    rowsEnter
      .append("rect")
      .attr("class", "bar bar--adjusted")
      .attr("x", 0)
      .attr("rx", 2)
      .attr("width", 0)
      .style("fill", "var(--series-adj)");

    rowsEnter
      .append("path")
      .attr("class", "bar-cap--adjusted")
      .attr("d", "M 0 -5 L 5 0 L 0 5 L -5 0 Z")
      .style("fill", "var(--series-adj)")
      .style("stroke", "var(--bg)")
      .style("stroke-width", 1.25);

    // Right-gutter active value + rank-shift pill
    rowsEnter
      .append("text")
      .attr("class", "row-value")
      .attr("y", ROW_HEIGHT / 2 + 4.5)
      .attr("text-anchor", "end");

    const deltaG = rowsEnter.append("g").attr("class", "delta-pill");
    deltaG.append("rect").attr("class", "delta-bg").attr("rx", 999).attr("height", 20).attr("y", -10);
    deltaG.append("text").attr("class", "delta-text").attr("y", 3.5).attr("text-anchor", "middle");

    const rowsMerge = rowsEnter.merge(rows);

    // Attach pointer & keyboard handlers cleanly on every update with fresh state
    rowsMerge
      .attr("aria-label", (d, i) => {
        const p = d.profiles[state.profileId];
        return `Rank ${i + 1}: ${d.name}, ${METRIC_INFO[activeMetric].label} ${formatEuro(
          p[activeMetric],
          state.period,
          true
        )}. Press Enter to inspect details.`;
      })
      .classed("is-selected", (d) => state.selectedCountry === d.code)
      .classed(
        "is-dimmed",
        (d) =>
          Boolean(state.selectedCountry && state.selectedCountry !== d.code) ||
          Boolean(!state.selectedCountry && state.hoveredCountry && state.hoveredCountry !== d.code)
      )
      .classed("is-hovered", (d) => state.hoveredCountry === d.code)
      .on("mouseenter", (event, d) => {
        onHoverCountry(d.code);
        tooltip.show(buildCountryTooltipHtml(d, state.profileId, state.period), event);
      })
      .on("mousemove", (event) => {
        tooltip.move(event);
      })
      .on("mouseleave", () => {
        onHoverCountry(null);
        tooltip.hide();
      })
      .on("click", (_, d) => {
        onSelectCountry(state.selectedCountry === d.code ? null : d.code);
      })
      .on("keydown", (event, d) => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          onSelectCountry(state.selectedCountry === d.code ? null : d.code);
        }
      });

    // Update layout coordinates for responsive gutters
    const rankX = -margin.left + (isNarrow ? 18 : 26);
    const flagX = -margin.left + (isNarrow ? 25 : 36);
    const nameX = flagX + FLAG_W + (isNarrow ? 6 : 10);
    const valueX = innerW + (isNarrow ? 62 : showShift ? 80 : 88);
    const deltaX = innerW + (isMedium ? 104 : 118);

    rowsMerge
      .select(".row-bg")
      .attr("x", -margin.left + 2)
      .attr("width", width - 4);

    rowsMerge
      .select(".row-sep")
      .attr("x1", -margin.left + 8)
      .attr("x2", innerW + margin.right - 8);

    rowsMerge
      .select(".row-rank")
      .attr("x", rankX)
      .text((_, i) => i + 1);

    rowsMerge
      .select(".flag-group")
      .attr("transform", `translate(${flagX}, ${(ROW_HEIGHT - FLAG_H) / 2})`);

    rowsMerge
      .select(".row-name")
      .attr("x", nameX)
      .style("font-size", isNarrow ? "11.5px" : "13.5px")
      .text((d) => {
        if (isNarrow && d.name.length > 10) {
          return d.name === "Netherlands" ? "Netherl." : d.name === "Luxembourg" ? "Luxemb." : d.name;
        }
        return d.name;
      });

    // Smoothly glide each country row to its new ranked Y coordinate
    rowsMerge
      .transition("rank-position")
      .duration(duration)
      .delay((_, i) => (duration > 0 ? Math.min(i * 8, 180) : 0))
      .ease(ease)
      .attr("transform", (_, i) => `translate(0, ${i * ROW_HEIGHT})`);

    // Animate Gross bar
    rowsMerge
      .select(".bar--gross")
      .classed("is-supporting", slots.gross.visible && !slots.gross.isLeading)
      .transition("bar-gross")
      .duration(duration)
      .ease(ease)
      .attr("y", slots.gross.y)
      .attr("height", slots.gross.h)
      .attr("width", (d) =>
        slots.gross.visible ? Math.max(0, x(scaleAmount(d.profiles[state.profileId].gross, state.period))) : 0
      )
      .attr("opacity", slots.gross.opacity);

    // Animate Net bar
    rowsMerge
      .select(".bar--net")
      .classed("is-supporting", slots.net.visible && !slots.net.isLeading)
      .transition("bar-net")
      .duration(duration)
      .ease(ease)
      .attr("y", slots.net.y)
      .attr("height", slots.net.h)
      .attr("width", (d) =>
        slots.net.visible ? Math.max(0, x(scaleAmount(d.profiles[state.profileId].net, state.period))) : 0
      )
      .attr("opacity", slots.net.opacity);

    // Animate Price-Adjusted Net bar + terminal diamond cap
    rowsMerge
      .select(".bar--adjusted")
      .classed("is-supporting", slots.adjustedNet.visible && !slots.adjustedNet.isLeading)
      .transition("bar-adj")
      .duration(duration)
      .ease(ease)
      .attr("y", slots.adjustedNet.y)
      .attr("height", slots.adjustedNet.h)
      .attr("width", (d) =>
        slots.adjustedNet.visible
          ? Math.max(0, x(scaleAmount(d.profiles[state.profileId].adjustedNet, state.period)))
          : 0
      )
      .attr("opacity", slots.adjustedNet.opacity);

    rowsMerge
      .select(".bar-cap--adjusted")
      .transition("cap-adj")
      .duration(duration)
      .ease(ease)
      .attr("transform", (d) => {
        const bx = slots.adjustedNet.visible
          ? x(scaleAmount(d.profiles[state.profileId].adjustedNet, state.period))
          : 0;
        const by = slots.adjustedNet.y + slots.adjustedNet.h / 2;
        const s = slots.adjustedNet.visible ? (enabledMetrics.length === 1 ? 1.25 : 1.05) : 0.01;
        return `translate(${bx}, ${by}) scale(${s})`;
      })
      .attr("opacity", slots.adjustedNet.opacity);

    // Smooth numeric counter transition for primary right-gutter value
    const valSel = rowsMerge
      .select(".row-value")
      .attr("x", valueX)
      .style("fill", (d) =>
        state.selectedCountry === d.code ? METRIC_INFO[activeMetric].colorVar : "var(--ink)"
      );

    if (duration === 0) {
      valSel.each(function (d) {
        const targetScaled = scaleAmount(d.profiles[state.profileId][activeMetric], state.period);
        this.__val = targetScaled;
        this.textContent = formatEuro(targetScaled, "annual");
      });
    } else {
      valSel
        .transition("val-counter")
        .duration(duration)
        .ease(ease)
        .tween("text", function (d) {
          const targetScaled = scaleAmount(d.profiles[state.profileId][activeMetric], state.period);
          const startScaled = typeof this.__val === "number" ? this.__val : targetScaled;
          const interp = d3.interpolateNumber(startScaled, targetScaled);
          return (t) => {
            const cur = interp(t);
            this.__val = cur;
            this.textContent = formatEuro(cur, "annual");
          };
        });
    }

    // Rank-shift pill (Net -> Adjusted when Adjusted active, or Gross -> Net when Net active with Gross)
    const deltaSel = rowsMerge.select(".delta-pill");
    deltaSel
      .transition("delta-fade")
      .duration(duration * 0.7)
      .attr("transform", `translate(${deltaX}, ${ROW_HEIGHT / 2})`)
      .attr("opacity", showShift ? 1 : 0);

    deltaSel.each(function (d) {
      const p = d.profiles[state.profileId];
      const shift = activeMetric === "adjustedNet" ? p.rankShiftNetToAdjusted : p.rankShiftGrossToNet;
      const g = d3.select(this);
      const pillWidth = isMedium ? 40 : 48;

      let bg = "var(--neutral-bg)";
      let fg = "var(--ink-faint)";
      let label = "—";
      if (shift > 0) {
        bg = "var(--up-bg)";
        fg = "var(--up)";
        label = `↑${shift}`;
      } else if (shift < 0) {
        bg = "var(--down-bg)";
        fg = "var(--down)";
        label = `↓${Math.abs(shift)}`;
      }

      g.select(".delta-bg")
        .attr("x", -pillWidth / 2)
        .attr("width", pillWidth)
        .style("fill", bg);
      g.select(".delta-text").style("fill", fg).text(label);
    });

    initialized = true;
  }

  function updateHighlights(state) {
    rowsG
      .selectAll("g.country-row")
      .classed("is-selected", (d) => state.selectedCountry === d.code)
      .classed(
        "is-dimmed",
        (d) =>
          Boolean(state.selectedCountry && state.selectedCountry !== d.code) ||
          Boolean(!state.selectedCountry && state.hoveredCountry && state.hoveredCountry !== d.code)
      )
      .classed("is-hovered", (d) => state.hoveredCountry === d.code);
  }

  return { update, updateHighlights };
}
