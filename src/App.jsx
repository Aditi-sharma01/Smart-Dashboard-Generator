import { useEffect, useMemo, useRef, useState } from "react";
import Papa from "papaparse";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

const CHART_COLORS = [
  "#2864dc",
  "#4f83e3",
  "#78a0ed",
  "#4f9d83",
  "#e4a344",
  "#8b78c7",
  "#718096",
  "#d17b67",
];

function UploadIcon() {
  return (
    <svg
      aria-hidden="true"
      className="upload-icon"
      viewBox="0 0 48 48"
      fill="none"
    >
      <path
        d="M24 31V11m0 0-8 8m8-8 8 8"
        stroke="currentColor"
        strokeWidth="2.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M12 27v8a3 3 0 0 0 3 3h18a3 3 0 0 0 3-3v-8"
        stroke="currentColor"
        strokeWidth="2.5"
        strokeLinecap="round"
      />
    </svg>
  );
}

function ChartIcon() {
  return (
    <svg
      aria-hidden="true"
      className="chart-icon"
      viewBox="0 0 48 48"
      fill="none"
    >
      <path
        d="M10 37V25h8v12h-8Zm10 0V15h8v22h-8Zm10 0V21h8v16h-8Z"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinejoin="round"
      />
      <path
        d="M8 40h32"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
      />
    </svg>
  );
}

function isMissingValue(value) {
  const text = String(value ?? "").trim();
  return text === "" || /^(?:n\/a|na|null|undefined)$/i.test(text);
}

function parseNumericValue(value) {
  let text = String(value ?? "").trim().replace(/[$£€¥]/g, "").trim();
  if (!text) return null;

  if (text.includes(",")) {
    if (!/^[+-]?\d{1,3}(?:,\d{3})+(?:\.\d+)?$/.test(text)) return null;
    text = text.replace(/,/g, "");
  }

  if (!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(text)) {
    return null;
  }

  const number = Number(text);
  return Number.isFinite(number) ? number : null;
}

function parseDateValue(value) {
  const text = String(value ?? "").trim();
  const isoDate = text.match(
    /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})(?:[Tt\s].*)?$/,
  );
  const numericDate = text.match(
    /^(\d{1,2})[./-](\d{1,2})[./-](\d{4})(?:[Tt\s].*)?$/,
  );
  let year;
  let month;
  let day;

  if (isoDate) {
    year = Number(isoDate[1]);
    month = Number(isoDate[2]);
    day = Number(isoDate[3]);
  } else if (numericDate) {
    const first = Number(numericDate[1]);
    const second = Number(numericDate[2]);
    year = Number(numericDate[3]);

    if (text.includes(".") || first > 12) {
      day = first;
      month = second;
    } else {
      month = first;
      day = second;
    }
  } else {
    const hasMonthName =
      /\b(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:tember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\b/i.test(
        text,
      );
    if (!hasMonthName || !/\b\d{4}\b/.test(text)) return null;
    const timestamp = Date.parse(text);
    return Number.isFinite(timestamp) ? timestamp : null;
  }

  const calendarDate = new Date(Date.UTC(year, month - 1, day));
  if (
    calendarDate.getUTCFullYear() !== year ||
    calendarDate.getUTCMonth() !== month - 1 ||
    calendarDate.getUTCDate() !== day
  ) {
    return null;
  }

  const timestamp = Date.parse(text);
  return Number.isFinite(timestamp)
    ? timestamp
    : Date.UTC(year, month - 1, day);
}

function getHeaderTokens(header) {
  return header
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/([A-Z])([A-Z][a-z])/g, "$1 $2")
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean);
}

function detectColumn(header, rows) {
  const values = rows
    .map((row) => String(row[header] ?? "").trim())
    .filter((value) => !isMissingValue(value));
  const uniqueCount = new Set(values).size;
  const uniqueRatio = values.length ? uniqueCount / values.length : 0;
  const tokens = getHeaderTokens(header);
  const identifierTokens = ["id", "identifier", "uuid", "guid", "key", "index", "serial"];
  const namedIdentifier = tokens.some((token) =>
    identifierTokens.includes(token),
  );
  const numberOrCodeIdentifier =
    tokens.some((token) => ["number", "no", "code"].includes(token)) &&
    uniqueRatio >= 0.8;
  const codedValues = values.filter(
    (value) => /[a-z]/i.test(value) && /\d/.test(value),
  ).length;
  const valueBasedIdentifier =
    values.length >= 5 && uniqueRatio >= 0.9 && codedValues / values.length >= 0.8;

  if (namedIdentifier || numberOrCodeIdentifier || valueBasedIdentifier) {
    return { name: header, type: "Identifier", uniqueCount };
  }

  const dateValues = values
    .map(parseDateValue)
    .filter((value) => value !== null);
  if (values.length > 0 && dateValues.length / values.length >= 0.8) {
    return { name: header, type: "Date", uniqueCount, dateValues };
  }

  const numericValues = values
    .map(parseNumericValue)
    .filter((value) => value !== null);
  if (values.length > 0 && numericValues.length / values.length >= 0.8) {
    return { name: header, type: "Numeric", uniqueCount, numericValues };
  }

  const categoryLimit = Math.max(3, Math.ceil(Math.sqrt(values.length)));
  const type =
    uniqueCount < values.length && uniqueCount <= categoryLimit
      ? "Categorical"
      : "Text";

  return { name: header, type, uniqueCount };
}

function formatNumber(value) {
  return new Intl.NumberFormat(undefined, { maximumFractionDigits: 2 }).format(
    value,
  );
}

function formatDate(timestamp) {
  return new Intl.DateTimeFormat(undefined, {
    day: "numeric",
    month: "short",
    timeZone: "UTC",
    year: "numeric",
  }).format(timestamp);
}

function isAdditiveMeasure(header) {
  const tokens = getHeaderTokens(header);
  const perUnitValue =
    tokens.some((token) => ["price", "cost", "value"].includes(token)) &&
    (tokens.includes("per") || tokens.includes("unit"));
  const rateLike = tokens.some((token) =>
    [
      "average",
      "avg",
      "day",
      "month",
      "percent",
      "percentage",
      "ratio",
      "rate",
      "rating",
      "score",
      "year",
    ].includes(token),
  );
  return !perUnitValue && !rateLike;
}

function generateKpis(rowCount, columns) {
  const kpis = [];
  const usedTitles = new Set();
  const addKpi = (title, value) => {
    const key = title.toLowerCase();
    if (kpis.length >= 6 || usedTitles.has(key)) return;
    usedTitles.add(key);
    kpis.push({ title, value });
  };

  addKpi("Total records", formatNumber(rowCount));

  const dateColumn = columns
    .filter((column) => column.type === "Date" && column.dateValues?.length)
    .sort((first, second) => second.dateValues.length - first.dateValues.length)[0];
  if (dateColumn) {
    const dateRange = dateColumn.dateValues.reduce(
      (range, timestamp) => ({
        earliest: Math.min(range.earliest, timestamp),
        latest: Math.max(range.latest, timestamp),
      }),
      { earliest: Infinity, latest: -Infinity },
    );
    addKpi(
      `Date range · ${dateColumn.name}`,
      `${formatDate(dateRange.earliest)} – ${formatDate(dateRange.latest)}`,
    );
  }

  const numericColumns = columns.filter(
    (column) =>
      column.type === "Numeric" &&
      column.numericValues?.length > 1 &&
      new Set(column.numericValues).size > 1,
  );
  const numericStats = numericColumns.map((column) => {
    const stats = column.numericValues.reduce(
      (result, value) => ({
        sum: result.sum + value,
        minimum: Math.min(result.minimum, value),
        maximum: Math.max(result.maximum, value),
      }),
      { sum: 0, minimum: Infinity, maximum: -Infinity },
    );
    return {
      column,
      ...stats,
      average: stats.sum / column.numericValues.length,
    };
  });

  for (const stats of numericStats.filter((item) =>
    isAdditiveMeasure(item.column.name),
  )) {
    if (Number.isFinite(stats.sum)) {
      addKpi(`Sum of ${stats.column.name}`, formatNumber(stats.sum));
    }
  }

  const averageStats = [...numericStats].sort(
    (first, second) => {
      const firstPriority = isAdditiveMeasure(first.column.name) ? 1 : 0;
      const secondPriority = isAdditiveMeasure(second.column.name) ? 1 : 0;
      return (
        firstPriority - secondPriority ||
        new Set(second.column.numericValues).size -
          new Set(first.column.numericValues).size
      );
    },
  );
  for (const stats of averageStats) {
    if (Number.isFinite(stats.average)) {
      addKpi(`Average ${stats.column.name}`, formatNumber(stats.average));
    }
  }

  for (const stats of numericStats) {
    addKpi(`Minimum ${stats.column.name}`, formatNumber(stats.minimum));
    addKpi(`Maximum ${stats.column.name}`, formatNumber(stats.maximum));
  }

  for (const column of columns.filter(
    (item) => item.type === "Categorical" && item.uniqueCount > 1,
  )) {
    addKpi(`Unique ${column.name}`, formatNumber(column.uniqueCount));
  }

  return kpis;
}

function getChartNumericColumns(columns) {
  return columns
    .filter(
      (column) =>
        column.type === "Numeric" &&
        column.numericValues?.length > 1 &&
        new Set(column.numericValues).size > 1,
    )
    .sort((first, second) => {
      const additivePriority =
        Number(isAdditiveMeasure(second.name)) -
        Number(isAdditiveMeasure(first.name));
      return (
        additivePriority ||
        new Set(second.numericValues).size - new Set(first.numericValues).size
      );
    });
}

function getCategoryGroups(rows, categoryName, numericName, aggregation) {
  const groups = new Map();
  for (const row of rows) {
    const category = String(row[categoryName] ?? "").trim();
    const value = parseNumericValue(row[numericName]);
    if (isMissingValue(category) || value === null) continue;

    const group = groups.get(category) ?? { sum: 0, count: 0 };
    group.sum += value;
    group.count += 1;
    groups.set(category, group);
  }

  const results = Array.from(groups, ([label, group]) => ({
    label,
    sum: group.sum,
    count: group.count,
    value: aggregation === "sum" ? group.sum : group.sum / group.count,
  })).sort((first, second) => second.value - first.value);

  const maxCategories = 9;
  if (results.length <= maxCategories) return results;

  const visible = results.slice(0, maxCategories);
  const remaining = results.slice(maxCategories);
  const otherLabel = visible.some((item) => item.label === "Other")
    ? "Other categories"
    : "Other";
  const other = remaining.reduce(
    (group, item) => ({
      sum: group.sum + item.sum,
      count: group.count + item.count,
    }),
    { sum: 0, count: 0 },
  );
  visible.push({
    label: otherLabel,
    sum: other.sum,
    count: other.count,
    value:
      aggregation === "sum" ? other.sum : other.sum / Math.max(other.count, 1),
  });
  return visible;
}

function getCategoryDistribution(rows, columnName) {
  const counts = new Map();
  for (const row of rows) {
    const value = String(row[columnName] ?? "").trim();
    if (isMissingValue(value)) continue;
    counts.set(value, (counts.get(value) ?? 0) + 1);
  }

  const categories = Array.from(counts, ([label, value]) => ({ label, value }))
    .sort((first, second) => second.value - first.value);
  if (categories.length <= 7) return categories;

  const visible = categories.slice(0, 7);
  const otherLabel = visible.some((item) => item.label === "Other")
    ? "Other categories"
    : "Other";
  visible.push({
    label: otherLabel,
    value: categories
      .slice(7)
      .reduce((total, category) => total + category.value, 0),
  });
  return visible;
}

function formatPeriod(key, interval) {
  const [year, month, day] = key.split("-").map(Number);
  const timestamp = Date.UTC(year, month - 1, day ?? 1);
  const options =
    interval === "month"
      ? { month: "short", timeZone: "UTC", year: "numeric" }
      : { day: "numeric", month: "short", timeZone: "UTC" };
  return new Intl.DateTimeFormat(undefined, options).format(timestamp);
}

function getDateGroups(rows, dateColumn, numericColumn, aggregation) {
  const observations = [];
  for (const row of rows) {
    const timestamp = parseDateValue(row[dateColumn.name]);
    const value = parseNumericValue(row[numericColumn.name]);
    if (timestamp === null || value === null) continue;

    const date = new Date(timestamp);
    const year = date.getUTCFullYear();
    const month = String(date.getUTCMonth() + 1).padStart(2, "0");
    const day = String(date.getUTCDate()).padStart(2, "0");
    observations.push({
      timestamp,
      value,
      dayKey: `${year}-${month}-${day}`,
    });
  }

  if (observations.length === 0) return null;

  const distinctDays = new Set();
  const dateRange = { earliest: Infinity, latest: -Infinity };
  for (const observation of observations) {
    distinctDays.add(observation.dayKey);
    dateRange.earliest = Math.min(dateRange.earliest, observation.timestamp);
    dateRange.latest = Math.max(dateRange.latest, observation.timestamp);
  }
  const daySpan =
    (dateRange.latest - dateRange.earliest) / (24 * 60 * 60 * 1000);
  const interval =
    distinctDays.size > 60 || daySpan > 120 ? "month" : "day";
  const groups = new Map();

  for (const observation of observations) {
    const key =
      interval === "month"
        ? observation.dayKey.slice(0, 7)
        : observation.dayKey;
    const group = groups.get(key) ?? { sum: 0, count: 0 };
    group.sum += observation.value;
    group.count += 1;
    groups.set(key, group);
  }

  const data = Array.from(groups, ([key, group]) => ({
    key,
    label: formatPeriod(key, interval),
    value: aggregation === "sum" ? group.sum : group.sum / group.count,
  })).sort((first, second) => first.key.localeCompare(second.key));

  if (data.length < 2) return null;
  return { data, interval };
}

function generateCharts(rows, columns) {
  const charts = [];
  const numericColumns = getChartNumericColumns(columns);
  const categoricalColumns = columns
    .filter((column) => column.type === "Categorical" && column.uniqueCount > 1)
    .sort((first, second) => first.uniqueCount - second.uniqueCount);
  const dateColumn = columns
    .filter((column) => column.type === "Date" && column.dateValues?.length)
    .sort((first, second) => second.dateValues.length - first.dateValues.length)[0];

  const barCategory = categoricalColumns[0];
  const barNumeric = numericColumns[0];
  if (barCategory && barNumeric) {
    const aggregation = isAdditiveMeasure(barNumeric.name) ? "sum" : "average";
    const data = getCategoryGroups(
      rows,
      barCategory.name,
      barNumeric.name,
      aggregation,
    );
    if (data.length > 1) {
      const aggregationLabel = aggregation === "sum" ? "Sum" : "Average";
      charts.push({
        id: "category-comparison",
        type: "bar",
        title: `${aggregationLabel} of ${barNumeric.name} by ${barCategory.name}`,
        description: `${aggregationLabel} grouped by ${barCategory.name}`,
        seriesLabel: `${aggregationLabel} of ${barNumeric.name}`,
        data,
        color: CHART_COLORS[0],
      });
    }
  }

  if (dateColumn && numericColumns.length > 0) {
    const primaryMetric = numericColumns[0];
    const primaryAggregation = isAdditiveMeasure(primaryMetric.name)
      ? "sum"
      : "average";
    const primaryData = getDateGroups(
      rows,
      dateColumn,
      primaryMetric,
      primaryAggregation,
    );
    if (primaryData) {
      const aggregationLabel = primaryAggregation === "sum" ? "Sum" : "Average";
      const intervalLabel =
        primaryData.interval === "month" ? "Month" : "Day";
      charts.push({
        id: "date-trend",
        type: "line",
        title: `${aggregationLabel} of ${primaryMetric.name} by ${intervalLabel}`,
        description: `Grouped by ${intervalLabel.toLowerCase()}`,
        seriesLabel: `${aggregationLabel} of ${primaryMetric.name}`,
        data: primaryData.data,
        color: CHART_COLORS[0],
      });
    }

    const secondaryMetric = numericColumns.find(
      (column) => column.name !== primaryMetric.name,
    );
    if (secondaryMetric) {
      const secondaryAggregation = isAdditiveMeasure(secondaryMetric.name)
        ? "sum"
        : "average";
      const secondaryData = getDateGroups(
        rows,
        dateColumn,
        secondaryMetric,
        secondaryAggregation,
      );
      if (secondaryData) {
        const aggregationLabel =
          secondaryAggregation === "sum" ? "Sum" : "Average";
        const intervalLabel =
          secondaryData.interval === "month" ? "Month" : "Day";
        charts.push({
          id: "date-area",
          type: "area",
          title: `${aggregationLabel} of ${secondaryMetric.name} by ${intervalLabel}`,
          description: `Grouped by ${intervalLabel.toLowerCase()}`,
          seriesLabel: `${aggregationLabel} of ${secondaryMetric.name}`,
          data: secondaryData.data,
          color: CHART_COLORS[1],
        });
      }
    }
  }

  const pieCategory =
    categoricalColumns.find((column) => column.name !== barCategory?.name) ??
    barCategory;
  if (pieCategory) {
    const data = getCategoryDistribution(rows, pieCategory.name);
    if (data.length > 1) {
      charts.push({
        id: "category-distribution",
        type: "pie",
        title: `Distribution of ${pieCategory.name}`,
        description: `Record count by ${pieCategory.name}`,
        data,
      });
    }
  }

  return charts.slice(0, 4);
}

function analyzeDataset(headers, rows) {
  const columns = headers.map((header) => detectColumn(header, rows));
  return {
    columns,
    kpis: generateKpis(rows.length, columns),
    charts: generateCharts(rows, columns),
  };
}

function DataChart({ chart }) {
  const formatTooltipValue = (value) => formatNumber(Number(value));
  const chartMargins = { top: 8, right: 12, bottom: 28, left: 0 };

  return (
    <article className="chart-card">
      <div className="chart-heading">
        <h3>{chart.title}</h3>
        <p>{chart.description}</p>
      </div>
      <div className="chart-body">
        <ResponsiveContainer width="100%" height="100%">
          {chart.type === "bar" ? (
            <BarChart data={chart.data} margin={chartMargins}>
              <CartesianGrid stroke="#edf0f5" vertical={false} />
              <XAxis
                dataKey="label"
                tick={{ fill: "#718096", fontSize: 10 }}
                tickLine={false}
                axisLine={false}
                interval="preserveStartEnd"
              />
              <YAxis
                width={72}
                tickFormatter={formatTooltipValue}
                tick={{ fill: "#718096", fontSize: 10 }}
                tickLine={false}
                axisLine={false}
              />
              <Tooltip formatter={formatTooltipValue} />
              <Legend wrapperStyle={{ fontSize: "11px" }} />
              <Bar
                dataKey="value"
                name={chart.seriesLabel}
                fill={chart.color}
                radius={[4, 4, 0, 0]}
                maxBarSize={48}
              />
            </BarChart>
          ) : chart.type === "line" ? (
            <LineChart data={chart.data} margin={chartMargins}>
              <CartesianGrid stroke="#edf0f5" vertical={false} />
              <XAxis
                dataKey="label"
                tick={{ fill: "#718096", fontSize: 10 }}
                tickLine={false}
                axisLine={false}
                minTickGap={18}
              />
              <YAxis
                width={72}
                tickFormatter={formatTooltipValue}
                tick={{ fill: "#718096", fontSize: 10 }}
                tickLine={false}
                axisLine={false}
              />
              <Tooltip formatter={formatTooltipValue} />
              <Legend wrapperStyle={{ fontSize: "11px" }} />
              <Line
                type="monotone"
                dataKey="value"
                name={chart.seriesLabel}
                stroke={chart.color}
                strokeWidth={2}
                dot={false}
                activeDot={{ r: 4 }}
              />
            </LineChart>
          ) : chart.type === "area" ? (
            <AreaChart data={chart.data} margin={chartMargins}>
              <CartesianGrid stroke="#edf0f5" vertical={false} />
              <XAxis
                dataKey="label"
                tick={{ fill: "#718096", fontSize: 10 }}
                tickLine={false}
                axisLine={false}
                minTickGap={18}
              />
              <YAxis
                width={72}
                tickFormatter={formatTooltipValue}
                tick={{ fill: "#718096", fontSize: 10 }}
                tickLine={false}
                axisLine={false}
              />
              <Tooltip formatter={formatTooltipValue} />
              <Legend wrapperStyle={{ fontSize: "11px" }} />
              <Area
                type="monotone"
                dataKey="value"
                name={chart.seriesLabel}
                stroke={chart.color}
                fill={chart.color}
                fillOpacity={0.16}
              />
            </AreaChart>
          ) : (
            <PieChart>
              <Pie
                data={chart.data}
                dataKey="value"
                nameKey="label"
                cx="50%"
                cy="45%"
                outerRadius={88}
                paddingAngle={2}
              >
                {chart.data.map((entry, index) => (
                  <Cell
                    key={`${entry.label}-${index}`}
                    fill={CHART_COLORS[index % CHART_COLORS.length]}
                  />
                ))}
              </Pie>
              <Tooltip formatter={formatTooltipValue} />
              <Legend
                verticalAlign="bottom"
                height={48}
                wrapperStyle={{ fontSize: "11px" }}
              />
            </PieChart>
          )}
        </ResponsiveContainer>
      </div>
    </article>
  );
}

function parseCsvFile(file) {
  return new Promise((resolve, reject) => {
    Papa.parse(file, {
      header: true,
      skipEmptyLines: "greedy",
      transformHeader: (header) => header.trim(),
      complete: (result) => {
        const headers = result.meta.fields ?? [];
        if (headers.length === 0 || headers.some((header) => !header.trim())) {
          reject(
            new Error("This CSV file does not have valid column headers."),
          );
          return;
        }

        if (result.errors.length > 0) {
          const firstError = result.errors[0];
          const message =
            firstError.code === "TooFewFields" ||
            firstError.code === "TooManyFields"
              ? "Some rows do not match the number of columns in the header."
              : "We couldn't parse this CSV file. Check its formatting and try again.";
          reject(new Error(message));
          return;
        }

        const rows = result.data
          .filter((row) =>
            headers.some((header) => String(row[header] ?? "").trim() !== ""),
          )
          .map((row) =>
            Object.fromEntries(
              headers.map((header) => [header, row[header] ?? ""]),
            ),
          );

        if (rows.length === 0) {
          reject(new Error("This CSV file does not contain any usable records."));
          return;
        }

        resolve({ headers, rows });
      },
      error: () => {
        reject(new Error("We couldn't read this file. Please try again."));
      },
    });
  });
}

function makeAiDatasetSummary(dataset, analysis) {
  const columns = analysis.columns.map((column) => {
    const values =
      column.type === "Numeric"
        ? column.numericValues
        : column.type === "Date"
          ? column.dateValues
          : null;
    let minimum = null;
    let maximum = null;

    if (values?.length) {
      const bounds = values.reduce(
        (result, value) => ({
          minimum: Math.min(result.minimum, value),
          maximum: Math.max(result.maximum, value),
        }),
        { minimum: Infinity, maximum: -Infinity },
      );
      minimum =
        column.type === "Date" ? formatDate(bounds.minimum) : bounds.minimum;
      maximum =
        column.type === "Date" ? formatDate(bounds.maximum) : bounds.maximum;
    }

    return {
      name: column.name,
      type: column.type,
      distinctCount: column.uniqueCount,
      minimum,
      maximum,
    };
  });

  const charts = analysis.charts.map((chart) => {
    const data =
      chart.data.length > 12
        ? [...chart.data.slice(0, 6), ...chart.data.slice(-6)]
        : chart.data;
    return {
      title: chart.title,
      type: chart.type,
      seriesLabel: chart.seriesLabel ?? "Record count",
      pointCount: chart.data.length,
      highlights: data.map((point) => ({
        label: point.label,
        value: point.value,
      })),
    };
  });

  return {
    recordCount: dataset.rows.length,
    currentDate: new Date().toISOString().slice(0, 10),
    columns,
    kpis: analysis.kpis,
    charts,
  };
}

function validateQuestionOperation(operation, columns) {
  if (!operation || typeof operation !== "object") {
    throw new Error("The AI returned an invalid question operation.");
  }

  const columnsByName = new Map(
    columns.map((column) => [column.name.toLowerCase(), column]),
  );
  const resolveColumn = (name, optional = false) => {
    if (name === null && optional) return null;
    if (typeof name !== "string") {
      throw new Error("The AI operation is missing a column name.");
    }
    const column = columnsByName.get(name.trim().toLowerCase());
    if (!column) {
      throw new Error(`The requested column "${name}" is not available.`);
    }
    return column;
  };
  const aggregations = new Set(["sum", "average", "count", "min", "max"]);
  const aggregation = operation.aggregation;
  if (aggregation !== null && !aggregations.has(aggregation)) {
    throw new Error("The requested calculation is not supported.");
  }

  const metric = resolveColumn(operation.metricColumn, true);
  if (
    aggregation &&
    aggregation !== "count" &&
    (!metric || metric.type !== "Numeric")
  ) {
    throw new Error("This calculation needs a suitable numeric column.");
  }
  if (metric && !aggregation) {
    throw new Error("A calculation type is required for the selected metric.");
  }

  const group = resolveColumn(operation.groupBy, true);
  if (group?.type === "Identifier") {
    throw new Error("Identifier columns cannot be used for grouping.");
  }

  if (!Array.isArray(operation.filters) || operation.filters.length > 3) {
    throw new Error("The requested filters are not supported.");
  }
  const filters = operation.filters.map((filter) => {
    if (!filter || typeof filter !== "object") {
      throw new Error("The AI returned an invalid filter.");
    }
    const column = resolveColumn(filter.column);
    const operator = filter.operator;
    const value = filter.value;
    const endValue = filter.endValue;
    const numericOperators = new Set([
      "equals",
      "greaterThan",
      "greaterOrEqual",
      "lessThan",
      "lessOrEqual",
      "between",
    ]);
    const dateOperators = new Set([
      "equals",
      "before",
      "after",
      "between",
      "lastCalendarMonth",
      "lastNDays",
    ]);
    const textOperators = new Set(["equals", "contains"]);
    const supportedOperators =
      column.type === "Numeric"
        ? numericOperators
        : column.type === "Date"
          ? dateOperators
          : textOperators;
    if (!supportedOperators.has(operator)) {
      throw new Error(`The filter is not compatible with "${column.name}".`);
    }

    if (operator === "lastCalendarMonth") {
      if (column.type !== "Date") {
        throw new Error("Last-month filters require a date column.");
      }
    } else if (operator === "lastNDays") {
      if (
        column.type !== "Date" ||
        !Number.isInteger(value) ||
        value < 1 ||
        value > 3650
      ) {
        throw new Error("The requested date range is invalid.");
      }
    } else if (operator === "between") {
      const validRange =
        column.type === "Numeric"
          ? parseNumericValue(value) !== null &&
            parseNumericValue(endValue) !== null
          : parseDateValue(value) !== null && parseDateValue(endValue) !== null;
      if (!validRange) {
        throw new Error("The requested range needs valid start and end values.");
      }
    } else if (
      operator === "contains" &&
      typeof value !== "string"
    ) {
      throw new Error("Text filters need a text value.");
    } else if (
      column.type === "Numeric" &&
      parseNumericValue(value) === null
    ) {
      throw new Error("Numeric filters need a valid numeric value.");
    } else if (
      column.type === "Date" &&
      !["lastCalendarMonth", "lastNDays"].includes(operator) &&
      parseDateValue(value) === null
    ) {
      throw new Error("Date filters need a valid date value.");
    } else if (
      !["Numeric", "Date"].includes(column.type) &&
      typeof value !== "string"
    ) {
      throw new Error("Text filters need a text value.");
    }

    return { column: column.name, type: column.type, operator, value, endValue };
  });

  const sortColumn = resolveColumn(operation.sortColumn, true);
  const sortDirection = operation.sortDirection;
  if (
    group &&
    sortColumn &&
    sortColumn.name !== group.name &&
    sortColumn.name !== metric?.name
  ) {
    throw new Error("Grouped results can only be sorted by the group or metric.");
  }
  if (
    sortDirection !== null &&
    !["ascending", "descending"].includes(sortDirection)
  ) {
    throw new Error("The requested sort direction is not supported.");
  }
  if (!group && sortDirection && !sortColumn) {
    throw new Error("Sorting records requires a dataset column.");
  }
  const limit = operation.limit;
  if (
    limit !== null &&
    (!Number.isInteger(limit) || limit < 1 || limit > 100)
  ) {
    throw new Error("The requested result limit is not supported.");
  }

  return {
    filters,
    metricColumn: metric?.name ?? null,
    aggregation: aggregation ?? (group ? "count" : null),
    groupBy: group?.name ?? null,
    sortColumn: sortColumn?.name ?? null,
    sortDirection,
    limit: limit ?? 50,
  };
}

function matchesQuestionFilter(row, filter) {
  const rawValue = row[filter.column];
  if (isMissingValue(rawValue)) return false;

  if (filter.operator === "lastCalendarMonth") {
    const timestamp = parseDateValue(rawValue);
    if (timestamp === null) return false;
    const now = new Date();
    const monthStart = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1);
    const previousMonthStart = Date.UTC(
      now.getUTCFullYear(),
      now.getUTCMonth() - 1,
      1,
    );
    return timestamp >= previousMonthStart && timestamp < monthStart;
  }

  if (filter.operator === "lastNDays") {
    const timestamp = parseDateValue(rawValue);
    return (
      timestamp !== null &&
      timestamp >= Date.now() - filter.value * 24 * 60 * 60 * 1000 &&
      timestamp <= Date.now()
    );
  }

  if (filter.operator === "contains") {
    return String(rawValue)
      .toLowerCase()
      .includes(String(filter.value).toLowerCase());
  }

  const comparable =
    filter.type === "Numeric"
      ? parseNumericValue(rawValue)
      : filter.type === "Date"
        ? parseDateValue(rawValue)
        : String(rawValue).trim().toLowerCase();
  if (comparable === null) return false;

  if (filter.operator === "between") {
    const start =
      filter.type === "Numeric"
        ? parseNumericValue(filter.value)
        : parseDateValue(filter.value);
    const end =
      filter.type === "Numeric"
        ? parseNumericValue(filter.endValue)
        : parseDateValue(filter.endValue);
    return start !== null && end !== null && comparable >= start && comparable <= end;
  }

  const expected =
    filter.type === "Numeric"
      ? parseNumericValue(filter.value)
      : filter.type === "Date"
        ? parseDateValue(filter.value)
        : String(filter.value).trim().toLowerCase();
  if (expected === null) return false;

  switch (filter.operator) {
    case "equals":
      return comparable === expected;
    case "greaterThan":
    case "after":
      return comparable > expected;
    case "greaterOrEqual":
      return comparable >= expected;
    case "lessThan":
    case "before":
      return comparable < expected;
    case "lessOrEqual":
      return comparable <= expected;
    default:
      return false;
  }
}

function executeQuestionOperation(dataset, columns, operation) {
  const matchingRows = dataset.rows.filter((row) =>
    operation.filters.every((filter) => matchesQuestionFilter(row, filter)),
  );
  const defaultLimit = operation.limit ?? 50;

  if (operation.groupBy) {
    const aggregation = operation.aggregation ?? "count";
    const groups = new Map();
    for (const row of matchingRows) {
      const rawLabel = String(row[operation.groupBy] ?? "").trim();
      const label = isMissingValue(rawLabel) ? "(Missing value)" : rawLabel;
      if (!groups.has(label)) {
        groups.set(label, {
          label,
          count: 0,
          sum: 0,
          minimum: Infinity,
          maximum: -Infinity,
          validCount: 0,
        });
      }
      const group = groups.get(label);
      if (aggregation === "count") {
        if (
          !operation.metricColumn ||
          !isMissingValue(row[operation.metricColumn])
        ) {
          group.count += 1;
        }
        continue;
      }

      const value = parseNumericValue(row[operation.metricColumn]);
      if (value === null) continue;
      group.count += 1;
      group.sum += value;
      group.minimum = Math.min(group.minimum, value);
      group.maximum = Math.max(group.maximum, value);
      group.validCount += 1;
    }

    const results = [...groups.values()]
      .map((group) => {
        let value;
        if (aggregation === "count") value = group.count;
        else if (aggregation === "sum") {
          value = group.validCount ? group.sum : null;
        }
        else if (aggregation === "average") {
          value = group.validCount ? group.sum / group.validCount : null;
        } else if (aggregation === "min") value = group.minimum;
        else value = group.maximum;
        return { label: group.label, value };
      })
      .filter((group) => group.value !== null && Number.isFinite(group.value));
    const direction = operation.sortDirection === "ascending" ? 1 : -1;
    if (operation.sortColumn === operation.groupBy) {
      results.sort(
        (first, second) =>
          direction * first.label.localeCompare(second.label, undefined, {
            sensitivity: "base",
          }),
      );
    } else {
      results.sort((first, second) => direction * (first.value - second.value));
    }
    const metricName = operation.metricColumn ?? "records";
    const label =
      aggregation === "count"
        ? `Record count by ${operation.groupBy}`
        : `${aggregation[0].toUpperCase()}${aggregation.slice(1)} of ${metricName} by ${operation.groupBy}`;

    return {
      kind: "table",
      label,
      headers: [operation.groupBy, label],
      rows: results.slice(0, defaultLimit).map((group) => [
        group.label,
        formatNumber(group.value),
      ]),
      matchedRecords: matchingRows.length,
      totalGroups: results.length,
    };
  }

  if (operation.aggregation) {
    const aggregation = operation.aggregation;
    if (aggregation === "count") {
      const count = operation.metricColumn
        ? matchingRows.filter(
            (row) => !isMissingValue(row[operation.metricColumn]),
          ).length
        : matchingRows.length;
      return {
        kind: "aggregate",
        label: operation.metricColumn
          ? `Count of ${operation.metricColumn}`
          : "Matching records",
        value: count,
        matchedRecords: matchingRows.length,
      };
    }

    const values = matchingRows
      .map((row) => parseNumericValue(row[operation.metricColumn]))
      .filter((value) => value !== null);
    if (values.length === 0) {
      throw new Error(
        `No matching records have a usable value in "${operation.metricColumn}".`,
      );
    }
    let value;
    if (aggregation === "sum") {
      value = values.reduce((total, current) => total + current, 0);
    } else if (aggregation === "average") {
      value = values.reduce((total, current) => total + current, 0) / values.length;
    } else {
      value = values.reduce(
        (extreme, current) =>
          aggregation === "min"
            ? Math.min(extreme, current)
            : Math.max(extreme, current),
        values[0],
      );
    }
    return {
      kind: "aggregate",
      label: `${aggregation[0].toUpperCase()}${aggregation.slice(1)} of ${operation.metricColumn}`,
      value,
      matchedRecords: matchingRows.length,
    };
  }

  const sortedRows = [...matchingRows];
  if (operation.sortColumn) {
    const column = columns.find((item) => item.name === operation.sortColumn);
    const direction = operation.sortDirection === "descending" ? -1 : 1;
    sortedRows.sort((first, second) => {
      const a =
        column?.type === "Numeric"
          ? parseNumericValue(first[operation.sortColumn])
          : column?.type === "Date"
            ? parseDateValue(first[operation.sortColumn])
            : String(first[operation.sortColumn] ?? "").toLowerCase();
      const b =
        column?.type === "Numeric"
          ? parseNumericValue(second[operation.sortColumn])
          : column?.type === "Date"
            ? parseDateValue(second[operation.sortColumn])
            : String(second[operation.sortColumn] ?? "").toLowerCase();
      if (a === null) return 1;
      if (b === null) return -1;
      return (a < b ? -1 : a > b ? 1 : 0) * direction;
    });
  }

  return {
    kind: "table",
    label: "Matching records",
    headers: dataset.headers,
    rows: sortedRows
      .slice(0, defaultLimit)
      .map((row) => dataset.headers.map((header) => row[header] ?? "")),
    matchedRecords: matchingRows.length,
  };
}

async function postAiRequest(endpoint, payload, signal) {
  let response;
  try {
    response = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      signal,
    });
  } catch (error) {
    if (error.name === "AbortError") throw error;
    if (error.name === "TimeoutError") {
      throw new Error("The AI request timed out.");
    }
    throw new Error(
      "Could not reach the AI service. Start the backend with npm run server and try again.",
    );
  }

  let result;
  try {
    result = await response.json();
  } catch {
    throw new Error("The AI service returned an invalid response.");
  }
  if (!response.ok) {
    const message =
      typeof result.message === "string"
        ? result.message
        : "The AI service could not complete the request.";
    const diagnostics = [];
    if (Number.isInteger(result.geminiHttpStatus)) {
      diagnostics.push(`Gemini HTTP ${result.geminiHttpStatus}`);
    }
    if (
      typeof result.geminiCode === "string" &&
      /^[a-zA-Z0-9_.-]{1,80}$/.test(result.geminiCode)
    ) {
      diagnostics.push(`code: ${result.geminiCode}`);
    }
    if (
      typeof result.geminiReason === "string" &&
      /^[a-zA-Z0-9_.-]{1,80}$/.test(result.geminiReason)
    ) {
      diagnostics.push(`reason: ${result.geminiReason}`);
    }
    throw new Error(
      diagnostics.length ? `${message} (${diagnostics.join("; ")}).` : message,
    );
  }
  return result;
}

function getExampleQuestions(columns) {
  const numericColumn = columns.find((column) => column.type === "Numeric");
  const categoricalColumn = columns.find(
    (column) =>
      column.type === "Categorical" ||
      column.type === "Text",
  );
  const dateColumn = columns.find((column) => column.type === "Date");
  const examples = [];

  if (dateColumn) {
    examples.push(`Show records from last month using ${dateColumn.name}`);
  }
  if (numericColumn && categoricalColumn) {
    examples.push(
      `Compare average ${numericColumn.name} by ${categoricalColumn.name}`,
    );
    examples.push(
      `Which ${categoricalColumn.name} has the highest total ${numericColumn.name}?`,
    );
  } else if (numericColumn) {
    examples.push(`What is the average ${numericColumn.name}?`);
  } else if (categoricalColumn) {
    examples.push(`Show the most common ${categoricalColumn.name} values`);
  }

  return examples.slice(0, 3);
}

function createLocalQuestionOperation(question, columns) {
  const normalized = question.toLowerCase();
  const mentioned = [...columns]
    .filter((column) => normalized.includes(column.name.toLowerCase()))
    .sort((first, second) => second.name.length - first.name.length);
  const metric = mentioned.find((column) => column.type === "Numeric");
  const group = mentioned.find(
    (column) =>
      column.type === "Categorical" || column.type === "Text",
  );
  const date = mentioned.find((column) => column.type === "Date");
  const lastMonth = /\blast month\b/.test(normalized);

  if (lastMonth && date) {
    return {
      filters: [{
        column: date.name,
        operator: "lastCalendarMonth",
        value: "",
        endValue: "",
      }],
      metricColumn: null,
      aggregation: null,
      groupBy: null,
      sortColumn: null,
      sortDirection: null,
      limit: 50,
    };
  }

  const asksForRecords =
    /\b(show|list|display|find)\b/.test(normalized) &&
    /\b(records|rows|entries)\b/.test(normalized) &&
    !/\b(only|where|with|from|after|before|between|containing|contains)\b/.test(
      normalized,
    );
  if (asksForRecords) {
    return {
      filters: [],
      metricColumn: null,
      aggregation: null,
      groupBy: null,
      sortColumn: null,
      sortDirection: null,
      limit: 50,
    };
  }

  const highest = /\b(highest|maximum|max|top|most)\b/.test(normalized);
  const lowest = /\b(lowest|minimum|min|bottom|least)\b/.test(normalized);
  const aggregation = /\b(average|avg|mean)\b/.test(normalized)
    ? "average"
    : /\b(total|sum)\b/.test(normalized)
      ? "sum"
      : highest
        ? "max"
        : lowest
          ? "min"
          : /\b(count|common|frequent|distribution)\b/.test(normalized)
            ? "count"
            : null;

  if (group && aggregation) {
    const sortDirection = highest
      ? "descending"
      : lowest || /\b(compare|sort|order|rank)\b/.test(normalized)
        ? "ascending"
        : null;
    return {
      filters: [],
      metricColumn: metric?.name ?? null,
      aggregation,
      groupBy: group.name,
      sortColumn: sortDirection
        ? aggregation === "count"
          ? group.name
          : metric?.name ?? group.name
        : null,
      sortDirection,
      limit: 50,
    };
  }

  if (metric && aggregation && !group) {
    return {
      filters: [],
      metricColumn: metric.name,
      aggregation,
      groupBy: null,
      sortColumn: null,
      sortDirection: null,
      limit: 50,
    };
  }

  throw new Error(
    "Local fallback needs a supported request with the exact dataset column names (for example, 'Compare average Quantity by Product').",
  );
}

function AIFeatures({ dataset, analysis, isLoading }) {
  const [insights, setInsights] = useState(null);
  const [insightsLoading, setInsightsLoading] = useState(false);
  const [insightsError, setInsightsError] = useState("");
  const [question, setQuestion] = useState("");
  const [questionLoading, setQuestionLoading] = useState(false);
  const [questionError, setQuestionError] = useState("");
  const [questionResult, setQuestionResult] = useState(null);
  const controllers = useRef(new Set());
  const examples = getExampleQuestions(analysis.columns);

  useEffect(() => {
    setInsights(null);
    setInsightsError("");
    setQuestion("");
    setQuestionError("");
    setQuestionResult(null);
    setInsightsLoading(false);
    setQuestionLoading(false);

    return () => {
      for (const controller of controllers.current) {
        controller.abort();
      }
      controllers.current.clear();
    };
  }, [dataset, isLoading]);

  async function generateInsights() {
    const controller = new AbortController();
    controllers.current.add(controller);
    setInsights(null);
    setInsightsError("");
    setInsightsLoading(true);
    try {
      const result = await postAiRequest(
        "/api/insights",
        { summary: makeAiDatasetSummary(dataset, analysis) },
        controller.signal,
      );
      if (!controller.signal.aborted) {
        if (
          !result.insights ||
          typeof result.insights.summary !== "string" ||
          !Array.isArray(result.insights.findings) ||
          !Array.isArray(result.insights.recommendations)
        ) {
          throw new Error("The AI service returned incomplete business insights.");
        }
        setInsights(result.insights);
      }
    } catch (error) {
      if (!controller.signal.aborted) {
        setInsightsError(error.message);
      }
    } finally {
      controllers.current.delete(controller);
      if (!controller.signal.aborted) setInsightsLoading(false);
    }
  }

  async function submitQuestion(event) {
    event.preventDefault();
    const submittedQuestion = question.trim();
    if (!submittedQuestion) return;

    const controller = new AbortController();
    controllers.current.add(controller);
    setQuestionResult(null);
    setQuestionError("");
    setQuestionLoading(true);
    const requestSignal = AbortSignal.any([
      controller.signal,
      AbortSignal.timeout(12000),
    ]);
    try {
      const result = await postAiRequest(
        "/api/ask",
        {
          question: submittedQuestion,
          summary: makeAiDatasetSummary(dataset, analysis),
        },
        requestSignal,
      );
      if (controller.signal.aborted) return;
      if (!result.answerable) {
        setQuestionResult({
          kind: "unsupported",
          message:
            result.reason ||
            "This question cannot be answered with the available columns.",
        });
        return;
      }

      const operation = validateQuestionOperation(
        result.operation,
        analysis.columns,
      );
      const calculated = executeQuestionOperation(
        dataset,
        analysis.columns,
        operation,
      );
      setQuestionResult({
        ...calculated,
        interpretation: result.interpretation,
      });
    } catch (error) {
      if (!controller.signal.aborted) {
        try {
          const operation = validateQuestionOperation(
            createLocalQuestionOperation(submittedQuestion, analysis.columns),
            analysis.columns,
          );
          const calculated = executeQuestionOperation(
            dataset,
            analysis.columns,
            operation,
          );
          setQuestionResult({
            ...calculated,
            interpretation:
              "Gemini was unavailable; this result was calculated locally from the recognized columns.",
          });
        } catch (fallbackError) {
          setQuestionError(
            `${error.message} ${fallbackError.message}`,
          );
        }
      }
    } finally {
      controllers.current.delete(controller);
      if (!controller.signal.aborted) setQuestionLoading(false);
    }
  }

  return (
    <div className="ai-features">
      <section className="ai-panel" aria-labelledby="ai-insights-title">
        <div className="ai-panel-heading">
          <div>
            <h3 id="ai-insights-title">AI Business Insights</h3>
            <p>
              Get findings and recommendations based on the calculated dataset
              summary.
            </p>
          </div>
          <button
            className="ai-action-button"
            type="button"
            onClick={generateInsights}
            disabled={isLoading || insightsLoading}
          >
            {insightsLoading ? (
              <>
                <span className="ai-spinner" aria-hidden="true" />
                Generating…
              </>
            ) : insights ? (
              "Regenerate insights"
            ) : (
              "Generate insights"
            )}
          </button>
        </div>

        {insightsLoading && (
          <p className="ai-status" role="status">
            Analysing your dataset summary…
          </p>
        )}
        {insightsError && (
          <p className="ai-error" role="alert">
            {insightsError}
          </p>
        )}
        {insights && (
          <div className="insights-content">
            <p className="insights-summary">{insights.summary}</p>
            {insights.findings.length > 0 && (
              <div className="insights-list">
                <h4>Key findings</h4>
                <ul>
                  {insights.findings.map((finding, index) => (
                    <li key={`${index}-${finding}`}>{finding}</li>
                  ))}
                </ul>
              </div>
            )}
            {insights.recommendations.length > 0 && (
              <div className="insights-list">
                <h4>Recommendations</h4>
                <ul>
                  {insights.recommendations.map((recommendation, index) => (
                    <li key={`${index}-${recommendation}`}>{recommendation}</li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}
      </section>

      <section className="ai-panel" aria-labelledby="ask-data-title">
        <div className="ai-panel-heading">
          <div>
            <h3 id="ask-data-title">Ask Your Data</h3>
            <p>
              Ask a question in plain English. Calculations run in your
              browser against the uploaded records.
            </p>
          </div>
        </div>
        <form className="question-form" onSubmit={submitQuestion}>
          <label className="visually-hidden" htmlFor="dataset-question">
            Ask a question about this dataset
          </label>
          <textarea
            id="dataset-question"
            value={question}
            onChange={(event) => setQuestion(event.target.value)}
            placeholder="For example, compare an average by category…"
            maxLength={500}
            rows={3}
            disabled={isLoading || questionLoading}
          />
          <button
            className="ai-action-button"
            type="submit"
            disabled={isLoading || questionLoading || !question.trim()}
          >
            {questionLoading ? (
              <>
                <span className="ai-spinner" aria-hidden="true" />
                Answering…
              </>
            ) : (
              "Ask question"
            )}
          </button>
        </form>

        {examples.length > 0 && (
          <div className="example-questions">
            <span>Try an example</span>
            <div className="example-question-list">
              {examples.map((example) => (
                <button
                  type="button"
                  className="example-question"
                  key={example}
                  onClick={() => setQuestion(example)}
                  disabled={isLoading || questionLoading}
                >
                  {example}
                </button>
              ))}
            </div>
          </div>
        )}

        {questionLoading && (
          <p className="ai-status" role="status">
            Interpreting your question and calculating the result…
          </p>
        )}
        {questionError && (
          <p className="ai-error" role="alert">
            {questionError}
          </p>
        )}
        {questionResult?.kind === "unsupported" && (
          <p className="ai-notice" role="status">
            {questionResult.message}
          </p>
        )}
        {questionResult?.kind === "aggregate" && (
          <div className="question-answer">
            {questionResult.interpretation && (
              <p className="answer-interpretation">
                {questionResult.interpretation}
              </p>
            )}
            <div className="answer-metric">
              <span>{questionResult.label}</span>
              <strong>{formatNumber(questionResult.value)}</strong>
              <small>
                Calculated from {formatNumber(questionResult.matchedRecords)}{" "}
                matching records
              </small>
            </div>
          </div>
        )}
        {questionResult?.kind === "table" && (
          <div className="question-answer">
            {questionResult.interpretation && (
              <p className="answer-interpretation">
                {questionResult.interpretation}
              </p>
            )}
            <p className="answer-result-count">
              {questionResult.kind === "table" &&
              questionResult.totalGroups !== undefined
                ? `Showing ${questionResult.rows.length} of ${questionResult.totalGroups} groups (${formatNumber(questionResult.matchedRecords)} matching records).`
                : `Showing ${questionResult.rows.length} of ${formatNumber(questionResult.matchedRecords)} matching records.`}
            </p>
            {questionResult.rows.length > 0 ? (
              <div className="table-scroll">
                <table className="preview-table answer-table">
                  <thead>
                    <tr>
                      {questionResult.headers.map((header) => (
                        <th key={header} scope="col">
                          {header}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {questionResult.rows.map((row, rowIndex) => (
                      <tr key={rowIndex}>
                        {row.map((value, cellIndex) => (
                          <td key={`${rowIndex}-${cellIndex}`}>{value}</td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="ai-notice">No records matched this question.</p>
            )}
          </div>
        )}
      </section>
    </div>
  );
}

function App() {
  const [dataset, setDataset] = useState(null);
  const [error, setError] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [loadingFileName, setLoadingFileName] = useState("");
  const analysis = useMemo(
    () => (dataset ? analyzeDataset(dataset.headers, dataset.rows) : null),
    [dataset],
  );

  async function handleFile(file) {
    setError("");

    if (!file.name.toLowerCase().endsWith(".csv")) {
      setError("Please choose a CSV file (.csv).");
      return;
    }

    if (file.size === 0) {
      setError("This CSV file is empty.");
      return;
    }

    setIsLoading(true);
    setLoadingFileName(file.name);

    try {
      const { headers, rows } = await parseCsvFile(file);
      setDataset({ fileName: file.name, headers, rows });
    } catch (parseError) {
      setError(
        parseError instanceof Error
          ? parseError.message
          : "We couldn't process this CSV file. Please check its format.",
      );
    } finally {
      setIsLoading(false);
      setLoadingFileName("");
    }
  }

  function handleFileChange(event) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (file) handleFile(file);
  }

  function handleDrop(event) {
    event.preventDefault();
    setIsDragging(false);
    if (isLoading) return;

    const file = event.dataTransfer.files?.[0];
    if (file) handleFile(file);
  }

  function removeDataset() {
    setDataset(null);
    setError("");
  }

  return (
    <main className="page-shell">
      <div className="dashboard-layout">
        <header className="page-header">
          <div className="brand-mark" aria-hidden="true">
            <ChartIcon />
          </div>
          <div>
            <p className="eyebrow">DATA, MADE CLEAR</p>
            <h1>Smart Dashboard Generator</h1>
            <p className="subtitle">
              Turn your CSV data into meaningful business insights.
            </p>
          </div>
        </header>

        <section className="upload-section" aria-labelledby="upload-title">
          <div className="section-heading">
            <div>
              <h2 id="upload-title">Start with your data</h2>
              <p>Upload a CSV file to begin building your dashboard.</p>
            </div>
            <span className="step-indicator">STEP 01</span>
          </div>

          <div
            className={`upload-area${isDragging ? " is-dragging" : ""}${
              isLoading ? " is-loading" : ""
            }`}
            onDragEnter={(event) => {
              event.preventDefault();
              if (!isLoading) setIsDragging(true);
            }}
            onDragOver={(event) => {
              event.preventDefault();
              if (!isLoading) event.dataTransfer.dropEffect = "copy";
            }}
            onDragLeave={(event) => {
              if (!event.currentTarget.contains(event.relatedTarget)) {
                setIsDragging(false);
              }
            }}
            onDrop={handleDrop}
          >
            <div className="upload-icon-wrap">
              <UploadIcon />
            </div>
            <h3>{dataset ? "Drop another CSV file here" : "Drop your CSV file here"}</h3>
            <p className="upload-hint">or browse files from your computer</p>
            <label
              className={`browse-button${isLoading ? " is-disabled" : ""}`}
            >
              {dataset ? "Choose another file" : "Browse files"}
              <input
                className="file-input"
                id="csv-file"
                type="file"
                accept=".csv"
                aria-label="Browse for a CSV file"
                disabled={isLoading}
                onChange={handleFileChange}
              />
            </label>
            <p className="file-note">CSV files supported</p>
            {isLoading && (
              <p className="processing-message" role="status">
                <span className="loading-spinner" aria-hidden="true" />
                Reading {loadingFileName}…
              </p>
            )}
          </div>
          {error && (
            <p className="upload-error" role="alert">
              {error}
            </p>
          )}
        </section>

        <section className="dashboard-section" aria-labelledby="dashboard-title">
          <div className="section-heading dashboard-heading">
            <div>
              <h2 id="dashboard-title">Your dashboard</h2>
              <p>
                {dataset
                  ? "Your data is ready to preview."
                  : "Your insights will appear here once your data is ready."}
              </p>
            </div>
          </div>

          {dataset ? (
            <div className="dataset-results">
              <div className="dataset-summary">
                <div className="dataset-file">
                  <span className="dataset-file-label">UPLOADED FILE</span>
                  <strong title={dataset.fileName}>{dataset.fileName}</strong>
                </div>
                <button
                  className="remove-button"
                  type="button"
                  onClick={removeDataset}
                >
                  Remove dataset
                </button>
              </div>

              <div className="dataset-stats">
                <div className="dataset-stat">
                  <strong>{dataset.rows.length}</strong>
                  <span>Records</span>
                </div>
                <div className="dataset-stat">
                  <strong>{dataset.headers.length}</strong>
                  <span>Columns</span>
                </div>
              </div>

              <div className="column-list">
                <h3>Detected columns</h3>
                <div className="column-type-list">
                  {analysis.columns.map((column) => (
                    <div className="column-type-row" key={column.name}>
                      <span className="column-type-name">{column.name}</span>
                      <span
                        className={`type-badge type-${column.type.toLowerCase()}`}
                      >
                        {column.type}
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              {analysis.kpis.length > 0 && (
                <div className="kpi-section">
                  <div className="preview-heading">
                    <h3>Key metrics</h3>
                    <span>Generated from your data</span>
                  </div>
                  <div className="kpi-grid">
                    {analysis.kpis.map((kpi) => (
                      <article className="kpi-card" key={kpi.title}>
                        <h4>{kpi.title}</h4>
                        <p title={kpi.value}>{kpi.value}</p>
                      </article>
                    ))}
                  </div>
                </div>
              )}

              <section className="visualization-section" aria-labelledby="visualizations-title">
                <div className="preview-heading">
                  <h3 id="visualizations-title">Data Visualizations</h3>
                  {analysis.charts.length > 0 && (
                    <span>{analysis.charts.length} charts from your data</span>
                  )}
                </div>
                {analysis.charts.length > 0 ? (
                  <div className="chart-grid">
                    {analysis.charts.map((chart) => (
                      <DataChart chart={chart} key={chart.id} />
                    ))}
                  </div>
                ) : (
                  <p className="chart-empty">
                    This dataset does not have enough suitable columns to create
                    visualizations.
                  </p>
                )}
              </section>

              <AIFeatures
                dataset={dataset}
                analysis={analysis}
                isLoading={isLoading}
              />

              <div className="preview-section">
                <div className="preview-heading">
                  <h3>Data preview</h3>
                  <span>First {Math.min(10, dataset.rows.length)} records</span>
                </div>
                <div className="table-scroll">
                  <table className="preview-table">
                    <thead>
                      <tr>
                        {dataset.headers.map((header) => (
                          <th key={header} scope="col">
                            {header}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {dataset.rows.slice(0, 10).map((row, rowIndex) => (
                        <tr key={rowIndex}>
                          {dataset.headers.map((header) => (
                            <td key={header}>{row[header]}</td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          ) : (
            <div className="empty-dashboard">
              <div className="empty-icon-wrap">
                <ChartIcon />
              </div>
              <h3>Your insights start here</h3>
              <p>Upload a CSV file to get started with your dashboard.</p>
            </div>
          )}
        </section>

        <footer className="page-footer">
          <span>Smart Dashboard Generator</span>
          <span>Simple insights from your data</span>
        </footer>
      </div>
    </main>
  );
}

export default App;
