// Complementary View 1: Animated Rank Shift Movers (Diverging Bars + 3-Stage Slopegraph)

import {
  formatSignedInt,
  getDuration,
  buildCountryTooltipHtml,
} from "./format.js";

const DIV_ROW_H = 34;
const SLOPE_ROW_H = 27;
const FLAG_W = 21;
const FLAG_H = 14;

export function createMoversChart(containerEl, { tooltip, onSelectCountry, onHoverCountry }) {
  const d3 = window.d3;
  const svg = d3
    .select(containerEl)
    .append("svg")
    .attr("class", "movers-svg")
    .attr("aria-label", "EU-27 salary rank shifts chart");
  const defs = svg.append("defs");
  const divergingG = svg.append("g").attr("class", "movers-diverging");
  const slopeG = svg.append("g").attr("class", "movers-slope");

  let lastMode = null;
  let lastDataRef = null;
  let initialized = false;

  function ensureClips(countries) {
    if (lastDataRef === countries) return;
    lastDataRef = countries;
    defs
      .selectAll("clipPath.movers-flag-clip")
      .data(countries, (d) => d.code)
      .join("clipPath")
      .attr("class", "movers-flag-clip")
      .attr("id", (d) => `movers-flag-clip-${d.code}`)
      .append("rect")
      .attr("width", FLAG_W)
      .attr("height", FLAG_H)
      .attr("rx", 2)
      .attr("ry", 2);
  }

  function renderDiverging(data, state, width, duration) {
    slopeG.style("display", "none");
    divergingG.style("display", null);

    const isNarrow = width < 560;
    const margin = isNarrow
      ? { top: 44, right: 64, bottom: 26, left: 122 }
      : { top: 46, right: 152, bottom: 28, left: 162 };

    const innerW = Math.max(100, width - margin.left - margin.right);
    const innerH = data.countries.length * DIV_ROW_H;
    const totalH = innerH + margin.top + margin.bottom;

    svg.attr("viewBox", `0 0 ${width} ${totalH}`).attr("width", width).attr("height", totalH);
    divergingG.attr("transform", `translate(${margin.left}, ${margin.top})`);

    const ease = d3.easeCubicOut;
    const sorted = [...data.countries].sort((a, b) => {
      const pa = a.profiles[state.profileId];
      const pb = b.profiles[state.profileId];
      if (pb.rankShiftNetToAdjusted !== pa.rankShiftNetToAdjusted) {
        return pb.rankShiftNetToAdjusted - pa.rankShiftNetToAdjusted;
      }
      return pa.ranks.adjustedNet - pb.ranks.adjustedNet;
    });

    const maxShift = Math.max(
      8,
      d3.max(sorted, (d) => Math.abs(d.profiles[state.profileId].rankShiftNetToAdjusted)) || 8
    );
    const domainBound = Math.ceil(maxShift / 2) * 2;
    const x = d3.scaleLinear().domain([-domainBound, domainBound]).range([0, innerW]);
    const zeroX = x(0);

    // Ensure structural layers inside divergingG
    let gridL = divergingG.select(".div-grid");
    if (gridL.empty()) {
      gridL = divergingG.append("g").attr("class", "div-grid");
      divergingG.append("g").attr("class", "axis div-axis-top");
      divergingG.append("line").attr("class", "div-zero-line");
      divergingG.append("text").attr("class", "col-header div-hdr-left");
      divergingG.append("text").attr("class", "col-header div-hdr-right");
      divergingG.append("g").attr("class", "div-rows");
    }

    const ticks = x.ticks(isNarrow ? 5 : 8);
    gridL
      .selectAll("line.grid-line")
      .data(ticks, (d) => d)
      .join(
        (enter) =>
          enter
            .append("line")
            .attr("class", "grid-line")
            .attr("x1", (d) => x(d))
            .attr("x2", (d) => x(d))
            .attr("y1", 0)
            .attr("y2", innerH),
        (upd) =>
          upd
            .transition()
            .duration(duration)
            .ease(ease)
            .attr("x1", (d) => x(d))
            .attr("x2", (d) => x(d))
            .attr("y2", innerH),
        (exit) => exit.remove()
      );

    const axisTop = d3
      .axisTop(x)
      .ticks(isNarrow ? 5 : 8)
      .tickSize(0)
      .tickPadding(8)
      .tickFormat((d) => (d > 0 ? `+${d}` : d < 0 ? `−${Math.abs(d)}` : "0"));

    const divAxisSel = divergingG.select(".div-axis-top");
    if (duration === 0) {
      divAxisSel.interrupt().call(axisTop).call((g) => {
        g.select(".domain").remove();
        g.selectAll(".tick").attr("opacity", 1);
      });
    } else {
      divAxisSel
        .transition()
        .duration(duration)
        .ease(ease)
        .call(axisTop)
        .call((g) => g.select(".domain").remove());
    }

    divergingG
      .select(".div-zero-line")
      .transition()
      .duration(duration)
      .ease(ease)
      .attr("x1", zeroX)
      .attr("x2", zeroX)
      .attr("y1", -4)
      .attr("y2", innerH + 4)
      .style("stroke", "var(--rule-strong)")
      .style("stroke-width", 1.5);

    divergingG
      .select(".div-hdr-left")
      .attr("x", zeroX - 10)
      .attr("y", -28)
      .attr("text-anchor", "end")
      .style("fill", "var(--down)")
      .text(isNarrow ? "← Dropped" : "← Dropped after living costs");

    divergingG
      .select(".div-hdr-right")
      .attr("x", zeroX + 10)
      .attr("y", -28)
      .attr("text-anchor", "start")
      .style("fill", "var(--up)")
      .text(isNarrow ? "Climbed →" : "Climbed after living costs →");

    const rows = divergingG
      .select(".div-rows")
      .selectAll("g.country-row")
      .data(sorted, (d) => d.code);

    const rowsEnter = rows
      .enter()
      .append("g")
      .attr("class", "country-row")
      .attr("tabindex", 0)
      .attr("role", "button")
      .attr("transform", (_, i) => `translate(0, ${i * DIV_ROW_H})`);

    rowsEnter
      .append("rect")
      .attr("class", "row-bg")
      .attr("rx", 5)
      .attr("y", 1)
      .attr("height", DIV_ROW_H - 2);

    const flagG = rowsEnter.append("g").attr("class", "flag-group");
    flagG
      .append("image")
      .attr("href", (d) => d.flag)
      .attr("width", FLAG_W)
      .attr("height", FLAG_H)
      .attr("preserveAspectRatio", "xMidYMid slice")
      .attr("clip-path", (d) => `url(#movers-flag-clip-${d.code})`);
    flagG
      .append("rect")
      .attr("class", "flag-frame")
      .attr("width", FLAG_W)
      .attr("height", FLAG_H)
      .attr("rx", 2)
      .attr("ry", 2);

    rowsEnter.append("text").attr("class", "row-name").attr("y", DIV_ROW_H / 2 + 4.5);

    rowsEnter
      .append("rect")
      .attr("class", "div-bar")
      .attr("y", (DIV_ROW_H - 14) / 2)
      .attr("height", 14)
      .attr("rx", 3)
      .attr("x", zeroX)
      .attr("width", 0);

    rowsEnter
      .append("circle")
      .attr("class", "div-zero-dot")
      .attr("cy", DIV_ROW_H / 2)
      .attr("r", 3.5)
      .style("fill", "var(--ink-faint)");

    rowsEnter
      .append("text")
      .attr("class", "div-shift-val")
      .attr("y", DIV_ROW_H / 2 + 4)
      .style("font-family", "var(--font-mono)")
      .style("font-size", "12px")
      .style("font-weight", 600);

    rowsEnter
      .append("text")
      .attr("class", "div-rank-path")
      .attr("y", DIV_ROW_H / 2 + 4)
      .style("font-family", "var(--font-mono)")
      .style("font-size", "11px")
      .style("fill", "var(--ink-faint)");

    const rowsMerge = rowsEnter.merge(rows);

    rowsMerge
      .attr("aria-label", (d) => {
        const p = d.profiles[state.profileId];
        return `${d.name}: rank change ${formatSignedInt(p.rankShiftNetToAdjusted)} places, from #${p.ranks.net} Net to #${p.ranks.adjustedNet} Price-Adjusted.`;
      })
      .classed("is-selected", (d) => state.selectedCountry === d.code)
      .classed(
        "is-dimmed",
        (d) =>
          Boolean(state.selectedCountry && state.selectedCountry !== d.code) ||
          Boolean(!state.selectedCountry && state.hoveredCountry && state.hoveredCountry !== d.code)
      )
      .on("mouseenter", (event, d) => {
        onHoverCountry(d.code);
        tooltip.show(buildCountryTooltipHtml(d, state.profileId, state.period), event);
      })
      .on("mousemove", (event) => tooltip.move(event))
      .on("mouseleave", () => {
        onHoverCountry(null);
        tooltip.hide();
      })
      .on("click", (_, d) => onSelectCountry(state.selectedCountry === d.code ? null : d.code))
      .on("keydown", (event, d) => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          onSelectCountry(state.selectedCountry === d.code ? null : d.code);
        }
      });

    rowsMerge
      .select(".row-bg")
      .attr("x", -margin.left + 2)
      .attr("width", width - 4);

    rowsMerge
      .select(".flag-group")
      .attr("transform", `translate(${-margin.left + 8}, ${(DIV_ROW_H - FLAG_H) / 2})`);

    rowsMerge
      .select(".row-name")
      .attr("x", -margin.left + 8 + FLAG_W + 8)
      .style("font-size", isNarrow ? "11.5px" : "13px")
      .text((d) =>
        isNarrow && d.name.length > 10
          ? d.name === "Netherlands"
            ? "Netherl."
            : d.name === "Luxembourg"
            ? "Luxemb."
            : d.name
          : d.name
      );

    rowsMerge
      .transition("div-pos")
      .duration(duration)
      .delay((_, i) => (duration > 0 ? Math.min(i * 7, 160) : 0))
      .ease(ease)
      .attr("transform", (_, i) => `translate(0, ${i * DIV_ROW_H})`);

    rowsMerge
      .select(".div-bar")
      .transition("div-bar")
      .duration(duration)
      .ease(ease)
      .attr("x", (d) => {
        const s = d.profiles[state.profileId].rankShiftNetToAdjusted;
        return s >= 0 ? zeroX : x(s);
      })
      .attr("width", (d) => {
        const s = d.profiles[state.profileId].rankShiftNetToAdjusted;
        return Math.abs(x(s) - zeroX);
      })
      .style("fill", (d) => {
        const s = d.profiles[state.profileId].rankShiftNetToAdjusted;
        return s > 0 ? "var(--up)" : s < 0 ? "var(--down)" : "var(--ink-faint)";
      });

    rowsMerge
      .select(".div-zero-dot")
      .transition("div-dot")
      .duration(duration)
      .attr("cx", zeroX)
      .attr("opacity", (d) => (d.profiles[state.profileId].rankShiftNetToAdjusted === 0 ? 1 : 0));

    rowsMerge
      .select(".div-shift-val")
      .attr("x", innerW + 14)
      .style("fill", (d) => {
        const s = d.profiles[state.profileId].rankShiftNetToAdjusted;
        return s > 0 ? "var(--up)" : s < 0 ? "var(--down)" : "var(--ink-faint)";
      })
      .text((d) => {
        const s = d.profiles[state.profileId].rankShiftNetToAdjusted;
        return s === 0 ? "0" : formatSignedInt(s);
      });

    rowsMerge
      .select(".div-rank-path")
      .attr("x", innerW + 52)
      .attr("opacity", isNarrow ? 0 : 1)
      .text((d) => {
        const r = d.profiles[state.profileId].ranks;
        return `#${r.net} → #${r.adjustedNet}`;
      });
  }

  function renderSlope(data, state, width, duration) {
    divergingG.style("display", "none");
    slopeG.style("display", null);

    const isNarrow = width < 600;
    const margin = isNarrow
      ? { top: 44, right: 78, bottom: 24, left: 78 }
      : { top: 46, right: 168, bottom: 26, left: 168 };

    const innerW = Math.max(120, width - margin.left - margin.right);
    const innerH = (data.countries.length - 1) * SLOPE_ROW_H + 20;
    const totalH = innerH + margin.top + margin.bottom;

    svg.attr("viewBox", `0 0 ${width} ${totalH}`).attr("width", width).attr("height", totalH);
    slopeG.attr("transform", `translate(${margin.left}, ${margin.top})`);

    const ease = d3.easeCubicOut;
    const colX = [0, innerW / 2, innerW];
    const y = (rank) => (rank - 1) * SLOPE_ROW_H + 10;

    let guides = slopeG.select(".slope-guides");
    if (guides.empty()) {
      guides = slopeG.append("g").attr("class", "slope-guides");
      slopeG.append("g").attr("class", "slope-lines");
    }

    const colDefs = [
      {
        x: colX[0],
        label: isNarrow ? "Gross" : "Gross Rank",
        anchor: isNarrow ? "end" : "middle",
        dx: isNarrow ? 10 : 0,
        color: "var(--series-gross-text)",
      },
      {
        x: colX[1],
        label: isNarrow ? "Net" : "Net Rank",
        anchor: "middle",
        dx: 0,
        color: "var(--series-net)",
      },
      {
        x: colX[2],
        label: isNarrow ? "Adjusted" : "Price-Adjusted",
        anchor: isNarrow ? "start" : "middle",
        dx: isNarrow ? -10 : 0,
        color: "var(--series-adj)",
      },
    ];

    guides
      .selectAll("line.slope-col-line")
      .data(colDefs)
      .join("line")
      .attr("class", "slope-col-line")
      .attr("x1", (d) => d.x)
      .attr("x2", (d) => d.x)
      .attr("y1", 0)
      .attr("y2", innerH)
      .style("stroke", "var(--gridline)")
      .style("stroke-width", 1.5);

    guides
      .selectAll("text.col-header")
      .data(colDefs)
      .join("text")
      .attr("class", "col-header")
      .attr("x", (d) => d.x + d.dx)
      .attr("y", -18)
      .attr("text-anchor", (d) => d.anchor)
      .style("font-size", isNarrow ? "10.5px" : "12px")
      .style("fill", (d) => d.color)
      .text((d) => d.label);

    function buildSlopePath(d) {
      const r = d.profiles[state.profileId].ranks;
      const y0 = y(r.gross);
      const y1 = y(r.net);
      const y2 = y(r.adjustedNet);
      const c1 = colX[0] + (colX[1] - colX[0]) * 0.45;
      const c2 = colX[0] + (colX[1] - colX[0]) * 0.55;
      const c3 = colX[1] + (colX[2] - colX[1]) * 0.45;
      const c4 = colX[1] + (colX[2] - colX[1]) * 0.55;
      return `M ${colX[0]} ${y0} C ${c1} ${y0}, ${c2} ${y1}, ${colX[1]} ${y1} C ${c3} ${y1}, ${c4} ${y2}, ${colX[2]} ${y2}`;
    }

    function lineStroke(d) {
      const s = d.profiles[state.profileId].rankShiftGrossToAdjusted;
      if (s >= 2) return "var(--up)";
      if (s <= -2) return "var(--down)";
      return "var(--series-gross-stroke)";
    }

    const activeCode = state.selectedCountry || state.hoveredCountry;

    const items = slopeG
      .select(".slope-lines")
      .selectAll("g.slope-item")
      .data(data.countries, (d) => d.code);

    const itemsEnter = items
      .enter()
      .append("g")
      .attr("class", "slope-item")
      .attr("tabindex", 0)
      .attr("role", "button")
      .style("cursor", "pointer");

    // Invisible wide hit area for effortless hovering
    itemsEnter
      .append("path")
      .attr("class", "slope-hit")
      .attr("fill", "none")
      .attr("stroke", "transparent")
      .attr("stroke-width", 14);

    itemsEnter
      .append("path")
      .attr("class", "slope-path")
      .attr("fill", "none")
      .attr("stroke-linecap", "round");

    for (const cls of ["pt-gross", "pt-net", "pt-adj"]) {
      itemsEnter.append("circle").attr("class", `slope-pt ${cls}`).attr("r", 3.5);
    }

    // Left label group (Gross rank) — flag wrapped in translated <g> so (0,0) aligns with clipPath
    const leftG = itemsEnter.append("g").attr("class", "slope-label-left");
    const leftFlagWrap = leftG
      .append("g")
      .attr("class", "slope-flag-wrap")
      .attr("transform", `translate(${-FLAG_W - 10}, ${-FLAG_H / 2})`);
    leftFlagWrap
      .append("image")
      .attr("href", (d) => d.flag)
      .attr("x", 0)
      .attr("y", 0)
      .attr("width", FLAG_W)
      .attr("height", FLAG_H)
      .attr("preserveAspectRatio", "xMidYMid slice")
      .attr("clip-path", (d) => `url(#movers-flag-clip-${d.code})`);
    leftFlagWrap
      .append("rect")
      .attr("class", "flag-frame")
      .attr("x", 0)
      .attr("y", 0)
      .attr("width", FLAG_W)
      .attr("height", FLAG_H)
      .attr("rx", 2);
    leftG
      .append("text")
      .attr("class", "slope-text-left")
      .attr("x", -FLAG_W - 15)
      .attr("y", 4)
      .attr("text-anchor", "end")
      .style("font-size", "12px");

    // Right label group (Adjusted rank) — flag wrapped in translated <g> so (0,0) aligns with clipPath
    const rightG = itemsEnter.append("g").attr("class", "slope-label-right");
    const rightFlagWrap = rightG
      .append("g")
      .attr("class", "slope-flag-wrap")
      .attr("transform", `translate(10, ${-FLAG_H / 2})`);
    rightFlagWrap
      .append("image")
      .attr("href", (d) => d.flag)
      .attr("x", 0)
      .attr("y", 0)
      .attr("width", FLAG_W)
      .attr("height", FLAG_H)
      .attr("preserveAspectRatio", "xMidYMid slice")
      .attr("clip-path", (d) => `url(#movers-flag-clip-${d.code})`);
    rightFlagWrap
      .append("rect")
      .attr("class", "flag-frame")
      .attr("x", 0)
      .attr("y", 0)
      .attr("width", FLAG_W)
      .attr("height", FLAG_H)
      .attr("rx", 2);
    rightG
      .append("text")
      .attr("class", "slope-text-right")
      .attr("x", FLAG_W + 15)
      .attr("y", 4)
      .attr("text-anchor", "start")
      .style("font-size", "12px");

    const itemsMerge = itemsEnter.merge(items);

    itemsMerge
      .on("mouseenter", (event, d) => {
        onHoverCountry(d.code);
        tooltip.show(buildCountryTooltipHtml(d, state.profileId, state.period), event);
      })
      .on("mousemove", (event) => tooltip.move(event))
      .on("mouseleave", () => {
        onHoverCountry(null);
        tooltip.hide();
      })
      .on("click", (_, d) => onSelectCountry(state.selectedCountry === d.code ? null : d.code))
      .on("keydown", (event, d) => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          onSelectCountry(state.selectedCountry === d.code ? null : d.code);
        }
      });

    itemsMerge.select(".slope-hit").attr("d", buildSlopePath);

    itemsMerge
      .select(".slope-path")
      .transition("slope-morph")
      .duration(duration)
      .ease(ease)
      .attr("d", buildSlopePath)
      .style("stroke", lineStroke);

    itemsMerge
      .select(".pt-gross")
      .transition("slope-pts")
      .duration(duration)
      .ease(ease)
      .attr("cx", colX[0])
      .attr("cy", (d) => y(d.profiles[state.profileId].ranks.gross))
      .style("fill", "var(--series-gross-stroke)");

    itemsMerge
      .select(".pt-net")
      .transition("slope-pts")
      .duration(duration)
      .ease(ease)
      .attr("cx", colX[1])
      .attr("cy", (d) => y(d.profiles[state.profileId].ranks.net))
      .style("fill", "var(--series-net)");

    itemsMerge
      .select(".pt-adj")
      .transition("slope-pts")
      .duration(duration)
      .ease(ease)
      .attr("cx", colX[2])
      .attr("cy", (d) => y(d.profiles[state.profileId].ranks.adjustedNet))
      .style("fill", "var(--series-adj)");

    itemsMerge
      .select(".slope-label-left")
      .transition("slope-lbls")
      .duration(duration)
      .ease(ease)
      .attr("transform", (d) => `translate(${colX[0]}, ${y(d.profiles[state.profileId].ranks.gross)})`);

    itemsMerge
      .select(".slope-label-right")
      .transition("slope-lbls")
      .duration(duration)
      .ease(ease)
      .attr("transform", (d) => `translate(${colX[2]}, ${y(d.profiles[state.profileId].ranks.adjustedNet)})`);

    itemsMerge.select(".slope-text-left").text((d) => {
      const r = d.profiles[state.profileId].ranks.gross;
      return isNarrow ? `${d.iso2.toUpperCase()} #${r}` : `${d.name} #${r}`;
    });

    itemsMerge.select(".slope-text-right").text((d) => {
      const r = d.profiles[state.profileId].ranks.adjustedNet;
      return isNarrow ? `#${r} ${d.iso2.toUpperCase()}` : `#${r} ${d.name}`;
    });

    applySlopeHighlight(activeCode);
  }

  function applySlopeHighlight(activeCode) {
    const items = slopeG.selectAll("g.slope-item");
    items.each(function (d) {
      const isFocused = activeCode === d.code;
      const isDim = Boolean(activeCode && !isFocused);
      const sel = d3.select(this);
      sel.attr("opacity", isDim ? 0.16 : 1);
      sel.select(".slope-path").attr("stroke-width", isFocused ? 3.5 : 1.8).attr("opacity", isFocused ? 1 : 0.78);
      sel.selectAll(".slope-pt").attr("r", isFocused ? 5 : 3.2);
      sel
        .selectAll(".slope-text-left, .slope-text-right")
        .style("fill", isFocused ? "var(--ink)" : "var(--ink-muted)")
        .style("font-weight", isFocused ? 700 : 500);
      if (isFocused) sel.raise();
    });
  }

  function update(data, state, options = {}) {
    const { instant = false } = options;
    const width = Math.max(300, Math.floor(containerEl.getBoundingClientRect().width || 960));
    ensureClips(data.countries);
    const modeChanged = lastMode !== state.moversMode;
    lastMode = state.moversMode;
    const duration = instant || !initialized || modeChanged ? 0 : getDuration(650);

    if (state.moversMode === "slope") {
      renderSlope(data, state, width, duration);
    } else {
      renderDiverging(data, state, width, duration);
    }

    initialized = true;
  }

  function updateHighlights(state) {
    if (state.moversMode === "slope") {
      applySlopeHighlight(state.selectedCountry || state.hoveredCountry);
    } else {
      divergingG
        .selectAll("g.country-row")
        .classed("is-selected", (d) => state.selectedCountry === d.code)
        .classed(
          "is-dimmed",
          (d) =>
            Boolean(state.selectedCountry && state.selectedCountry !== d.code) ||
            Boolean(!state.selectedCountry && state.hoveredCountry && state.hoveredCountry !== d.code)
        );
    }
  }

  return { update, updateHighlights };
}
