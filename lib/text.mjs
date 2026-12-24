// 纯文本卡片的排版工具：主页 pinned gist 卡片按代码块渲染，
// 带行号、不解析 markdown、大约只露 5 行，所以图形只能靠等宽字符拼。

const BAR_SYMS = "░▏▎▍▌▋▊▉█";
const SPARK_SYMS = "▁▂▃▄▅▆▇█";

export function bar(percent, size) {
  const clamped = Math.max(0, Math.min(100, Number(percent) || 0));
  const frac = Math.floor((size * 8 * clamped) / 100);
  const full = Math.floor(frac / 8);

  if (full >= size) return BAR_SYMS[8].repeat(size);

  return (BAR_SYMS[8].repeat(full) + BAR_SYMS[frac % 8]).padEnd(size, BAR_SYMS[0]);
}

// 平方根占比：日用量常有 10 倍级尖峰，线性缩放下整排柱子会被压成一条扁带。
// 文字趋势卡和 SVG 卡共用这一个口径。
export function sqrtShare(value, max) {
  return Math.sqrt(Math.max(0, value)) / Math.sqrt(max);
}

// 多行柱状图：每个数值一根柱子，用 8 分之一方块从底部堆起来。
export function barChart(values, size, rows, sqrt = false) {
  const nums = values.slice(-size).map((v) => Number(v) || 0);
  const max = Math.max(...nums, 1);
  const eighths = rows * 8;
  const scale = sqrt ? (v) => sqrtShare(v, max) : (v) => v / max;
  const lines = [];

  for (let row = 0; row < rows; row += 1) {
    const fromBottom = rows - 1 - row;

    lines.push(
      nums
        .map((value) => {
          const filled = Math.round(scale(value) * eighths) - fromBottom * 8;
          const level = Math.min(8, Math.max(0, filled));

          return level === 0 ? " " : level === 8 ? SPARK_SYMS[7] : SPARK_SYMS[level - 1];
        })
        .join("")
        .replace(/\s+$/, ""),
    );
  }

  return lines;
}
export function compact(value) {
  const units = [
    [1e12, "T"],
    [1e9, "B"],
    [1e6, "M"],
    [1e3, "K"],
  ];

  for (const [size, suffix] of units) {
    if (Math.abs(value) < size) continue;

    return `${(Math.round((value / size) * 100) / 100).toFixed(2).replace(/\.?0+$/, "")}${suffix}`;
  }

  return String(value);
}

export function trim(text, len) {
  const str = String(text ?? "");

  return str.length > len ? `${str.slice(0, Math.max(0, len - 1))}…` : str;
}

// 按「显示宽度」截断：中文标题用 trim() 会被当成 1 格，实际占 2 格，
// 卡片里直接折行。这里按 displayWidth 累计，超了才补省略号。
export function trimWidth(text, width) {
  const str = String(text ?? "");
  if (displayWidth(str) <= width) return str;

  const ellipsis = "…";
  const room = width - displayWidth(ellipsis);
  let out = "";
  let used = 0;

  for (const ch of str) {
    const next = used + displayWidth(ch);
    if (next > room) break;

    out += ch;
    used = next;
  }

  return out + ellipsis;
}

export function relative(iso) {
  const diff = Date.now() - new Date(iso).getTime();
  const mins = Math.floor(diff / 60000);

  if (mins < 60) return `${Math.max(0, mins)}m`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h`;

  return `${Math.floor(hours / 24)}d`;
}

// 中日韩字符占两格，等宽对齐时按显示宽度补齐。
export function displayWidth(text) {
  let width = 0;

  for (const ch of String(text)) {
    width += /[\u1100-\u115F\u2E80-\uA4CF\uAC00-\uD7A3\uF900-\uFAFF\uFE30-\uFE4F\uFF00-\uFF60\uFFE0-\uFFE6]/.test(ch) ? 2 : 1;
  }

  return width;
}

export function padWidth(text, width, { end = true } = {}) {
  const str = String(text);
  const gap = Math.max(0, width - displayWidth(str));

  return end ? str + " ".repeat(gap) : " ".repeat(gap) + str;
}
