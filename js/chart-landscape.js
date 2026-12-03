// Complementary View 2: Animated 2D Flag Scatter Plot
// Mode A: Effective Deductions (%) vs. Price Level Index
// Mode B: Nominal Net Salary (€) vs. Price Level Index (with Iso-Purchasing-Power rays)

import {
  formatEuro,
  formatAxisEuro,
  formatPct,
  scaleAmount,
  getDuration,
  buildCountryTooltipHtml,
} from "./format.js";

function resolveLabelOffsets(points, innerW, innerH, pinR) {
  // Deterministic label solver that repels against BOTH other labels AND all 27 circular flag pins
  const placed = points.map((p) => ({
    code: p.code,
    ax: p.cx,
    ay: p.cy,
    x: p.cx,
    y: p.cy - pinR - 7,
    w: Math.max(20, p.label.length * (pinR < 10 ? 5.9 : 6.4)),
    h: 13,
  }));

  const pinKeepout = pinR + 4;

  for (let iter = 0; iter < 36; iter++) {
    // 1. Repel labels away from each other
    for (let i = 0; i < placed.length; i++) {
      const a = placed[i];
      for (let j = i + 1; j < placed.length; j++) {
        const b = placed[j];
        const dx = a.x - b.x;
        const dy = a.y - b.y;
        const minX = (a.w + b.w) / 2 + 5;
        const minY = (a.h + b.h) / 2 + 3;
        if (Math.abs(dx) < minX && Math.abs(dy) < minY) {
          const pushY = (minY - Math.abs(dy)) * 0.55;
          if (dy <= 0) {
            a.y -= pushY;
            b.y += pushY;
          } else {
            a.y += pushY;
            b.y -= pushY;
          }
          const pushX = (minX - Math.abs(dx)) * 0.22;
          if (dx <= 0) {
            a.x -= pushX;
            b.x += pushX;
          } else {
            a.x += pushX;
            b.x -= pushX;
          }
        }
      }
    }

    // 2. Repel every label away from EVERY circular flag pin
    for (let i = 0; i < placed.length; i++) {
      const a = placed[i];
      for (let j = 0; j < points.length; j++) {
        const pin = points[j];
        const dx = a.x - pin.cx;
        const dy = a.y - 3 - pin.cy; // label text center is slightly above baseline
        const minX = a.w / 2 + pinKeepout;
        const minY = a.h / 2 + pinKeepout;
        if (Math.abs(dx) < minX && Math.abs(dy) < minY) {
          const overlapX = minX - Math.abs(dx);
          const overlapY = minY - Math.abs(dy);
          if (overlapY <= overlapX) {
            a.y += (dy <= 0 ? -1 : 1) * (overlapY * 0.72 + 0.5);
          } else {
            a.x += (dx <= 0 ? -1 : 1) * (overlapX * 0.72 + 0.5);
          }
        }
      }

      // Gentle spring back toward own pin + clamp inside plot bounds
      a.x += (a.ax - a.x) * 0.05;
      a.y += (a.ay - pinR - 7 - a.y) * 0.03;
      a.x = Math.max(a.w / 2 + 4, Math.min(innerW - a.w / 2 - 4, a.x));
      a.y = Math.max(20, Math.min(innerH - 8, a.y));
    }
  }

  return new Map(placed.map((p) => [p.code, { dx: p.x - p.ax, dy: p.y - p.ay }]));
}

function drawBadgeLabel(parent, { x, y, text, anchor = "start", color = "var(--eu-rule)", fontSize = "11px" }) {
  const g = parent.append("g").attr("class", "ref-badge");
  const textEl = g
    .append("text")
    .attr("x", x)
    .attr("y", y)
    .attr("text-anchor", anchor)
    .style("font-family", "var(--font-mono)")
    .style("font-size", fontSize)
    .style("font-weight", 600)
    .style("fill", color)
    .text(text);

  const approxW = text.length * 6.4 + 10;
  const rx = anchor === "end" ? x - approxW + 4 : anchor === "middle" ? x - approxW / 2 : x - 4;
  g.insert("rect", "text")
    .attr("x", rx)
    .attr("y", y - 11.5)
    .attr("width", approxW)
    .attr("height", 15)
    .attr("rx", 3)
    .style("fill", "var(--bg)")
    .style("opacity", 0.92);

  return textEl;
}

export function createLandscapeChart(containerEl, { tooltip, onSelectCountry, onHoverCountry }) {
  const d3 = window.d3;
  const svg = d3
    .select(containerEl)
    .append("svg")
    .attr("class", "landscape-svg")
    .attr("aria-label", "EU-27 taxes, price levels, and net pay scatter plot");
  const defs = svg.append("defs");

  const flagCircleClip = defs
    .append("clipPath")
    .attr("id", "landscape-flag-circle")
    .append("circle")
    .attr("r", 11);

  const rootG = svg.append("g").attr("class", "landscape-root");
  const gridG = rootG.append("g").attr("class", "landscape-grid");
  const contourG = rootG.append("g").attr("class", "landscape-contours");
  const refG = rootG.append("g").attr("class", "landscape-refs");
  const quadG = rootG.append("g").attr("class", "landscape-quadrants");
  const axisXG = rootG.append("g").attr("class", "axis axis--x");
  const axisYG = rootG.append("g").attr("class", "axis axis--y");
  const xTitle = rootG.append("text").attr("class", "axis-title").attr("text-anchor", "middle");
  const yTitle = rootG.append("text").attr("class", "axis-title").attr("text-anchor", "middle");
  const dotsG = rootG.append("g").attr("class", "landscape-dots");

  const plotClip = defs.append("clipPath").attr("id", "landscape-plot-clip").append("rect");

  let initialized = false;

  function update(data, state, options = {}) {
    const { instant = false } = options;
    const width = Math.max(300, Math.floor(containerEl.getBoundingClientRect().width || 960));
    const isNarrow = width < 580;
    const pinR = isNarrow ? 8.5 : 11;
    flagCircleClip.attr("r", pinR);

    const margin = isNarrow
      ? { top: 32, right: 20, bottom: 52, left: 54 }
      : { top: 32, right: 108, bottom: 54, left: 68 };

    const height = isNarrow ? 450 : 510;
    const innerW = Math.max(140, width - margin.left - margin.right);
    const innerH = height - margin.top - margin.bottom;

    svg.attr("viewBox", `0 0 ${width} ${height}`).attr("width", width).attr("height", height);
    rootG.attr("transform", `translate(${margin.left}, ${margin.top})`);
    plotClip.attr("x", 0).attr("y", 0).attr("width", innerW).attr("height", innerH);
    contourG.attr("clip-path", "url(#landscape-plot-clip)");

    const duration = instant || !initialized ? 0 : getDuration(650);
    const ease = d3.easeCubicOut;
    const isDeduction = state.landscapeMode === "deduction";
    const euProfile = data.euAverage.profiles[state.profileId];

    // X scale: Price Level Index (A01, EU-27 = 100)
    const x = d3.scaleLinear().domain([50, 160]).range([0, innerW]);

    // Y scale depends on mode
    let y;
    if (isDeduction) {
      const vals = data.countries.map((c) => c.profiles[state.profileId].effectiveDeductionPct);
      const minY = Math.min(0, Math.floor((d3.min(vals) - 4) / 5) * 5);
      const maxY = Math.ceil((d3.max(vals) + 4) / 5) * 5;
      y = d3.scaleLinear().domain([minY, Math.max(45, maxY)]).range([innerH, 0]);
    } else {
      const vals = data.countries.map((c) => scaleAmount(c.profiles[state.profileId].net, state.period));
      const maxY = d3.max(vals) * 1.12;
      y = d3.scaleLinear().domain([0, maxY]).nice(5).range([innerH, 0]);
    }

    const xTicks = x.ticks(isNarrow ? 5 : 7);
    const yTicks = y.ticks(5);

    gridG
      .selectAll("line.grid-x")
      .data(xTicks, (d) => d)
      .join("line")
      .attr("class", "grid-line grid-x")
      .attr("x1", (d) => x(d))
      .attr("x2", (d) => x(d))
      .attr("y1", 0)
      .attr("y2", innerH);

    gridG
      .selectAll("line.grid-y")
      .data(yTicks, (d) => d)
      .join(
        (enter) => {
          const line = enter
            .append("line")
            .attr("class", "grid-line grid-y")
            .attr("x1", 0)
            .attr("x2", innerW)
            .attr("y1", (d) => y(d))
            .attr("y2", (d) => y(d));
          if (duration > 0) {
            line.attr("opacity", 0).transition().duration(duration).attr("opacity", 1);
          } else {
            line.attr("opacity", 1);
          }
          return line;
        },
        (upd) =>
          duration === 0
            ? upd.interrupt().attr("x2", innerW).attr("y1", (d) => y(d)).attr("y2", (d) => y(d)).attr("opacity", 1)
            : upd.transition().duration(duration).ease(ease).attr("x2", innerW).attr("y1", (d) => y(d)).attr("y2", (d) => y(d)).attr("opacity", 1),
        (exit) =>
          duration === 0 ? exit.remove() : exit.transition().duration(duration * 0.5).attr("opacity", 0).remove()
      );

    // Axes — call directly when duration === 0 so entering ticks never stay stuck at opacity: 0
    const xAxis = d3
      .axisBottom(x)
      .tickValues(xTicks)
      .tickSize(0)
      .tickPadding(10)
      .tickFormat((d) => `${d}`);

    const yAxis = d3
      .axisLeft(y)
      .tickValues(yTicks)
      .tickSize(0)
      .tickPadding(8)
      .tickFormat((d) => (isDeduction ? `${d}%` : formatAxisEuro(d, state.period)));

    if (duration === 0) {
      axisXG
        .interrupt()
        .attr("transform", `translate(0, ${innerH})`)
        .call(xAxis)
        .call((g) => {
          g.select(".domain").remove();
          g.selectAll(".tick").attr("opacity", 1);
        });
      axisYG
        .interrupt()
        .call(yAxis)
        .call((g) => {
          g.select(".domain").remove();
          g.selectAll(".tick").attr("opacity", 1);
        });
    } else {
      axisXG
        .attr("transform", `translate(0, ${innerH})`)
        .transition()
        .duration(duration)
        .ease(ease)
        .call(xAxis)
        .call((g) => g.select(".domain").remove());

      axisYG
        .transition()
        .duration(duration)
        .ease(ease)
        .call(yAxis)
        .call((g) => g.select(".domain").remove());
    }

    xTitle
      .attr("x", innerW / 2)
      .attr("y", innerH + 42)
      .text(isNarrow ? "Price Level Index (EU-27 = 100)" : "Price Level Index (2024, EU-27 average = 100)");

    yTitle
      .attr("transform", `translate(${isNarrow ? -42 : -52}, ${innerH / 2}) rotate(-90)`)
      .text(
        isDeduction
          ? "Effective Deduction Rate (% of Gross)"
          : `Nominal Net Salary (${state.period === "monthly" ? "€/month" : "€/year"})`
      );

    // Reference lines & editorial annotations
    refG.selectAll("*").remove();
    contourG.selectAll("*").remove();
    quadG.selectAll("*").remove();

    refG
      .append("line")
      .attr("class", "eu-avg-line")
      .attr("x1", x(100))
      .attr("x2", x(100))
      .attr("y1", 0)
      .attr("y2", innerH);

    refG
      .append("text")
      .attr("class", "eu-avg-label")
      .attr("x", x(100))
      .attr("y", -11)
      .attr("text-anchor", "middle")
      .text("EU-27 prices (100)");

    if (isDeduction) {
      const euDed = euProfile.effectiveDeductionPct;
      refG
        .append("line")
        .attr("class", "eu-avg-line")
        .attr("x1", 0)
        .attr("x2", innerW)
        .attr("y1", y(euDed))
        .attr("y2", y(euDed));

      // Place pill-backed EU-27 avg badge on the open left side where PLI 50..56 sits clear of flags
      drawBadgeLabel(refG, {
        x: 8,
        y: y(euDed) - 7,
        anchor: "start",
        text: `EU-27 avg (${formatPct(euDed)})`,
      });

      if (!isNarrow) {
        const quads = [
          { x: 10, y: 15, anchor: "start", text: "Lower prices · Higher deductions" },
          { x: innerW - 10, y: 15, anchor: "end", text: "Higher prices · Higher deductions" },
          { x: 10, y: innerH - 10, anchor: "start", text: "Lower prices · Lower deductions" },
          { x: innerW - 10, y: innerH - 10, anchor: "end", text: "Higher prices · Lower deductions" },
        ];
        quadG
          .selectAll("text.quadrant-label")
          .data(quads)
          .join("text")
          .attr("class", "quadrant-label")
          .attr("x", (d) => d.x)
          .attr("y", (d) => d.y)
          .attr("text-anchor", (d) => d.anchor)
          .text((d) => d.text);
      }
    } else {
      // Diagonal Iso-Purchasing-Power rays: Net = adjLevel * (PLI / 100)
      const euAdj = scaleAmount(euProfile.adjustedNet, state.period);
      const stepBase = state.period === "monthly" ? 1000 : 10000;
      const levels = [
        Math.round((euAdj * 0.75) / (stepBase / 2)) * (stepBase / 2),
        euAdj,
        Math.round((euAdj * 1.25) / (stepBase / 2)) * (stepBase / 2),
      ];

      for (const lvl of levels) {
        const isEuRay = Math.abs(lvl - euAdj) < 1;
        const x1Dom = 50;
        const x2Dom = 160;
        const y1Dom = lvl * (x1Dom / 100);
        const y2Dom = lvl * (x2Dom / 100);

        contourG
          .append("line")
          .attr("x1", x(x1Dom))
          .attr("y1", y(y1Dom))
          .attr("x2", x(x2Dom))
          .attr("y2", y(y2Dom))
          .style("stroke", isEuRay ? "var(--series-adj)" : "var(--rule-strong)")
          .style("stroke-width", isEuRay ? 1.75 : 1)
          .style("stroke-dasharray", isEuRay ? "5 4" : "2 4")
          .style("opacity", isEuRay ? 0.92 : 0.65);

        if (!isNarrow) {
          let labelX = innerW + 8;
          let labelY = y(y2Dom) + 4;
          if (labelY < 12) {
            const topPli = (y.domain()[1] / lvl) * 100;
            labelX = Math.min(innerW + 8, x(topPli));
            labelY = 12;
          }
          refG
            .append("text")
            .attr("x", labelX)
            .attr("y", labelY)
            .style("font-family", "var(--font-mono)")
            .style("font-size", "10.5px")
            .style("font-weight", isEuRay ? 600 : 500)
            .style("fill", isEuRay ? "var(--series-adj)" : "var(--ink-faint)")
            .text(
              isEuRay
                ? `EU-27 PP (${formatAxisEuro(lvl, state.period)})`
                : `${formatAxisEuro(lvl, state.period)} PP`
            );
        } else if (isEuRay) {
          // Compact mobile callout anchored cleanly at top-left without crossing vertical EU line
          drawBadgeLabel(refG, {
            x: 8,
            y: 16,
            anchor: "start",
            color: "var(--series-adj)",
            fontSize: "10px",
            text: `Dashed: EU-27 PP (${formatAxisEuro(lvl, state.period)})`,
          });
        }
      }

      if (!isNarrow) {
        // Keep legend badge strictly left of the PLI=100 line so it never crosses it
        drawBadgeLabel(quadG, {
          x: 10,
          y: 16,
          anchor: "start",
          color: "var(--ink-faint)",
          fontSize: "10.5px",
          text: "Above dashed ray = above EU-27 purchasing power",
        });
      }
    }

    // Compute exact screen coordinates + pin-aware non-overlapping label positions
    const points = data.countries.map((c) => {
      const p = c.profiles[state.profileId];
      const cx = x(c.priceLevelIndex);
      const cy = isDeduction ? y(p.effectiveDeductionPct) : y(scaleAmount(p.net, state.period));
      const label = isNarrow ? c.iso2.toUpperCase() : c.name;
      return { country: c, code: c.code, cx, cy, label };
    });

    const offsets = resolveLabelOffsets(points, innerW, innerH, pinR);

    const nodes = dotsG.selectAll("g.flag-pin").data(points, (d) => d.code);

    const nodesEnter = nodes
      .enter()
      .append("g")
      .attr("class", "flag-pin")
      .attr("tabindex", 0)
      .attr("role", "button")
      .style("cursor", "pointer")
      .attr("transform", (d) => `translate(${d.cx}, ${d.cy})`);

    nodesEnter
      .append("line")
      .attr("class", "pin-leader")
      .style("stroke", "var(--rule-strong)")
      .style("stroke-width", 1)
      .style("pointer-events", "none");

    nodesEnter
      .append("circle")
      .attr("class", "pin-halo")
      .style("fill", "var(--series-adj-soft)")
      .style("opacity", 0);

    nodesEnter
      .append("image")
      .attr("class", "pin-flag-img")
      .attr("href", (d) => d.country.flag)
      .attr("preserveAspectRatio", "xMidYMid slice")
      .attr("clip-path", "url(#landscape-flag-circle)");

    nodesEnter
      .append("circle")
      .attr("class", "pin-ring")
      .style("fill", "none")
      .style("stroke", "var(--flag-border)")
      .style("stroke-width", 1.25);

    nodesEnter
      .append("text")
      .attr("class", "scatter-label")
      .attr("text-anchor", "middle");

    const nodesMerge = nodesEnter.merge(nodes);

    nodesMerge
      .attr("aria-label", (d) => {
        const p = d.country.profiles[state.profileId];
        return `${d.country.name}: Price level ${d.country.priceLevelIndex}, effective deduction ${formatPct(
          p.effectiveDeductionPct
        )}, net salary ${formatEuro(p.net, state.period, true)}.`;
      })
      .on("mouseenter", (event, d) => {
        onHoverCountry(d.code);
        tooltip.show(buildCountryTooltipHtml(d.country, state.profileId, state.period), event);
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

    nodesMerge.select(".pin-halo").attr("r", pinR + 4);
    nodesMerge
      .select(".pin-flag-img")
      .attr("x", -pinR * 1.5)
      .attr("y", -pinR)
      .attr("width", pinR * 3)
      .attr("height", pinR * 2);
    nodesMerge.select(".pin-ring").attr("r", pinR);

    if (duration === 0) {
      nodesMerge.interrupt().attr("transform", (d) => `translate(${d.cx}, ${d.cy})`);
      nodesMerge
        .select(".scatter-label")
        .interrupt()
        .style("font-size", isNarrow ? "9.5px" : "11px")
        .text((d) => d.label)
        .attr("x", (d) => offsets.get(d.code).dx)
        .attr("y", (d) => offsets.get(d.code).dy);
    } else {
      nodesMerge
        .transition("scatter-move")
        .duration(duration)
        .ease(ease)
        .attr("transform", (d) => `translate(${d.cx}, ${d.cy})`);

      nodesMerge
        .select(".scatter-label")
        .style("font-size", isNarrow ? "9.5px" : "11px")
        .text((d) => d.label)
        .transition("scatter-lbl")
        .duration(duration)
        .ease(ease)
        .attr("x", (d) => offsets.get(d.code).dx)
        .attr("y", (d) => offsets.get(d.code).dy);
    }

    // Subtle leader line only when label was pushed noticeably away from its circular flag
    nodesMerge.select(".pin-leader").each(function (d) {
      const off = offsets.get(d.code);
      const dist = Math.hypot(off.dx, off.dy);
      const line = d3.select(this);
      if (dist > pinR + 14) {
        const ux = off.dx / dist;
        const uy = off.dy / dist;
        line
          .attr("x1", ux * (pinR + 1))
          .attr("y1", uy * (pinR + 1))
          .attr("x2", off.dx - ux * 6)
          .attr("y2", off.dy - 3 - uy * 4)
          .attr("opacity", 0.65);
      } else {
        line.attr("opacity", 0);
      }
    });

    applyHighlight(state);
    initialized = true;
  }

  function applyHighlight(state) {
    const activeCode = state.selectedCountry || state.hoveredCountry;
    dotsG.selectAll("g.flag-pin").each(function (d) {
      const isFocused = activeCode === d.code;
      const isDim = Boolean(activeCode && !isFocused);
      const sel = d3.select(this);
      sel.attr("opacity", isDim ? 0.22 : 1);
      sel.select(".pin-halo").style("opacity", isFocused ? 1 : 0);
      sel
        .select(".pin-ring")
        .style("stroke", isFocused ? "var(--series-adj)" : "var(--flag-border)")
        .style("stroke-width", isFocused ? 2.25 : 1.25);
      sel.select(".scatter-label").style("font-weight", isFocused ? 700 : 600);
      if (isFocused) sel.raise();
    });
  }

  return { update, updateHighlights: applyHighlight };
}
