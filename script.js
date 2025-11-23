const currency = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

const MS_IN_YEAR = 365 * 24 * 60 * 60 * 1000;

const selectors = {
  paymentMode: document.getElementById("paymentMode"),
  leaseType: document.getElementById("leaseType"),
  commencement: document.getElementById("commencement"),
  payment: document.getElementById("payment"),
  increaseRate: document.getElementById("increaseRate"),
  termYears: document.getElementById("termYears"),
  paymentsPerYear: document.getElementById("paymentsPerYear"),
  paymentTiming: document.getElementById("paymentTiming"),
  discountRate: document.getElementById("discountRate"),
  directCosts: document.getElementById("directCosts"),
  incentives: document.getElementById("incentives"),
  customSchedule: document.getElementById("customSchedule"),
  runButton: document.getElementById("runButton"),
  downloadCsv: document.getElementById("downloadCsv"),
  scheduleTable: document.getElementById("scheduleTable").querySelector("tbody"),
  liabilityValue: document.getElementById("liabilityValue"),
  rouValue: document.getElementById("rouValue"),
  paymentsValue: document.getElementById("paymentsValue"),
  expenseValue: document.getElementById("expenseValue"),
  periodsLabel: document.getElementById("periodsLabel"),
  rouDetail: document.getElementById("rouDetail"),
  expenseDetail: document.getElementById("expenseDetail"),
  journalEntries: document.getElementById("journalEntries"),
};

function initDefaults() {
  const today = new Date();
  selectors.commencement.value = today.toISOString().split("T")[0];
}

function togglePaymentFields(mode) {
  const standard = document.querySelectorAll('[data-mode="standard"]');
  const custom = document.querySelectorAll('[data-mode="custom"]');
  standard.forEach((el) => el.classList.toggle("hidden", mode === "custom"));
  custom.forEach((el) => el.classList.toggle("hidden", mode !== "custom"));
}

function formatCurrency(value) {
  const safe = isFinite(value) ? value : 0;
  return currency.format(Math.round(safe * 100) / 100);
}

function round2(value) {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

function addMonths(date, months) {
  const result = new Date(date.getTime());
  result.setMonth(result.getMonth() + months);
  return result;
}

function formatDate(date) {
  const d = new Date(date);
  const month = `${d.getMonth() + 1}`.padStart(2, "0");
  const day = `${d.getDate()}`.padStart(2, "0");
  return `${d.getFullYear()}-${month}-${day}`;
}

function parseInputs() {
  const termYears = parseFloat(selectors.termYears.value) || 0;
  const paymentsPerYear = parseInt(selectors.paymentsPerYear.value, 10) || 1;
  const periods = Math.max(0, Math.round(termYears * paymentsPerYear));
  return {
    paymentMode: selectors.paymentMode.value,
    leaseType: selectors.leaseType.value,
    commencement: selectors.commencement.value ? new Date(selectors.commencement.value) : null,
    payment: Math.max(0, parseFloat(selectors.payment.value) || 0),
    increaseRate: Math.max(0, parseFloat(selectors.increaseRate.value) || 0),
    termYears,
    paymentsPerYear,
    paymentTiming: selectors.paymentTiming.value,
    discountRate: Math.max(0, parseFloat(selectors.discountRate.value) || 0),
    directCosts: Math.max(0, parseFloat(selectors.directCosts.value) || 0),
    incentives: Math.max(0, parseFloat(selectors.incentives.value) || 0),
    customSchedule: selectors.customSchedule.value,
    periods,
  };
}

function parseCustomSchedule(text, commencement) {
  if (!text || !commencement) return [];
  return text
    .split(/\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      let [datePart, rawAmount] = line.split(",").map((p) => p.trim());
      if (!rawAmount && line.includes(" ")) {
        const parts = line.split(/\s+/);
        datePart = parts[0];
        rawAmount = parts.slice(1).join(" ");
      }
      const amount = parseFloat((rawAmount || "").replace(/[$,]/g, ""));
      const date = datePart ? new Date(datePart) : null;
      if (!date || Number.isNaN(date.getTime()) || Number.isNaN(amount)) return null;
      if (date < commencement) return null;
      return { date, amount: Math.max(0, amount) };
    })
    .filter(Boolean)
    .sort((a, b) => a.date - b.date);
}

function generateStandardPayments(config) {
  const payments = [];
  const monthsPerPeriod = Math.round(12 / config.paymentsPerYear);
  let currentDate = new Date(config.commencement.getTime());
  for (let i = 0; i < config.periods; i += 1) {
    const yearIndex = Math.floor(i / config.paymentsPerYear);
    const stepUp = Math.pow(1 + config.increaseRate / 100, yearIndex);
    const amount = config.payment * stepUp;
    payments.push({ date: new Date(currentDate.getTime()), amount });
    currentDate = addMonths(currentDate, monthsPerPeriod);
  }
  return payments;
}

function buildSchedule(config) {
  const {
    paymentMode,
    leaseType,
    commencement,
    paymentsPerYear,
    paymentTiming,
    discountRate,
    directCosts,
    incentives,
  } = config;

  if (!commencement) {
    return {
      schedule: [],
      initialLiability: 0,
      initialROU: 0,
      straightLineExpense: 0,
      totalPayments: 0,
      periods: 0,
    };
  }

  const paymentRows = paymentMode === "custom"
    ? parseCustomSchedule(config.customSchedule, commencement)
    : generateStandardPayments(config);

  const actualPeriods = paymentRows.length;
  if (actualPeriods === 0) {
    return {
      schedule: [],
      initialLiability: 0,
      initialROU: 0,
      straightLineExpense: 0,
      totalPayments: 0,
      periods: 0,
    };
  }

  const totalPayments = paymentRows.reduce((sum, row) => sum + row.amount, 0);
  let initialLiability = 0;

  if (paymentMode === "custom") {
    const annualRate = discountRate / 100;
    paymentRows.forEach((row) => {
      const yearsOut = Math.max(0, (row.date - commencement) / MS_IN_YEAR);
      const factor = Math.pow(1 + annualRate, yearsOut);
      initialLiability += factor === 0 ? row.amount : row.amount / factor;
    });
  } else {
    const periodRate = (discountRate / 100) / paymentsPerYear;
    paymentRows.forEach((row, idx) => {
      const power = paymentTiming === "advance" ? idx : idx + 1;
      if (periodRate === 0) {
        initialLiability += row.amount;
      } else {
        const factor = Math.pow(1 + periodRate, power);
        initialLiability += row.amount / factor;
      }
    });
  }

  const initialROU = Math.max(0, initialLiability + directCosts - incentives);
  const straightLineExpense = leaseType === "operating" && actualPeriods > 0
    ? Math.max((totalPayments + directCosts - incentives) / actualPeriods, 0)
    : 0;
  const financeAmort = leaseType === "finance" && actualPeriods > 0 ? initialROU / actualPeriods : 0;

  const schedule = [];
  let liability = initialLiability;
  let rou = initialROU;
  let prevDate = new Date(commencement.getTime());
  const periodRate = (discountRate / 100) / paymentsPerYear;

  paymentRows.forEach((row, idx) => {
    const beginLiability = liability;
    const beginROU = rou;
    let interest = 0;
    let principal = 0;
    let cash = row.amount;

    if (paymentMode === "custom") {
      const yearsElapsed = Math.max(0, (row.date - prevDate) / MS_IN_YEAR);
      interest = liability * (discountRate / 100) * yearsElapsed;
      const totalWithInterest = liability + interest;
      const appliedCash = Math.min(cash, totalWithInterest);
      principal = Math.max(appliedCash - interest, 0);
      liability = totalWithInterest - appliedCash;
      prevDate = row.date;
    } else if (paymentTiming === "advance") {
      principal = Math.min(cash, liability);
      liability -= principal;
      interest = liability * periodRate;
      liability += interest;
    } else {
      interest = liability * periodRate;
      const totalWithInterest = liability + interest;
      cash = Math.min(cash, totalWithInterest);
      principal = Math.max(cash - interest, 0);
      liability = totalWithInterest - cash;
    }

    if (Math.abs(liability) < 0.01) {
      liability = 0;
    }

    let amortization = leaseType === "finance" ? financeAmort : Math.max(straightLineExpense - interest, 0);
    if (idx === actualPeriods - 1) {
      amortization = rou;
    }
    rou = Math.max(rou - amortization, 0);

    schedule.push({
      period: idx + 1,
      date: new Date(row.date.getTime()),
      beginLiability,
      payment: cash,
      interest,
      principal,
      endLiability: liability,
      amortization,
      beginROU,
      endROU: rou,
      expense: leaseType === "operating" ? straightLineExpense : interest + amortization,
    });
  });

  return {
    schedule,
    initialLiability,
    initialROU,
    straightLineExpense,
    totalPayments,
    periods: actualPeriods,
  };
}

function renderSchedule(schedule) {
  selectors.scheduleTable.innerHTML = "";
  const fragment = document.createDocumentFragment();
  schedule.forEach((row) => {
    const tr = document.createElement("tr");
    const cells = [
      row.period,
      formatDate(row.date),
      formatCurrency(row.beginLiability),
      formatCurrency(row.payment),
      formatCurrency(row.interest),
      formatCurrency(row.principal),
      formatCurrency(row.endLiability),
      formatCurrency(row.amortization),
      formatCurrency(row.endROU),
      formatCurrency(row.expense),
    ];
    cells.forEach((value) => {
      const td = document.createElement("td");
      td.textContent = value;
      tr.appendChild(td);
    });
    fragment.appendChild(tr);
  });
  selectors.scheduleTable.appendChild(fragment);
}

function buildYearlyEntries(schedule, leaseType) {
  const byYear = new Map();
  schedule.forEach((row) => {
    const year = row.date.getFullYear();
    if (!byYear.has(year)) {
      byYear.set(year, {
        payments: 0,
        interest: 0,
        amortization: 0,
        principal: 0,
        expense: 0,
      });
    }
    const bucket = byYear.get(year);
    bucket.payments += row.payment;
    bucket.interest += row.interest;
    bucket.amortization += row.amortization;
    bucket.principal += row.principal;
    bucket.expense += row.expense;
  });

  const cards = [];
  [...byYear.entries()].sort(([a], [b]) => a - b).forEach(([year, totals]) => {
    const { payments, interest, amortization, principal, expense } = totals;
    const card = document.createElement("div");
    card.className = "journal__card";
    card.innerHTML = `<p class="eyebrow">Year ${year}</p>`;

    const ul = document.createElement("ul");
    if (leaseType === "finance") {
      const lines = [
        ["Dr Interest expense", formatCurrency(interest)],
        ["Dr Amortization expense", formatCurrency(amortization)],
        ["Dr Lease liability", formatCurrency(principal)],
        ["Cr Cash", formatCurrency(payments)],
        ["Cr Right-of-use asset", formatCurrency(amortization)],
      ];
      lines.forEach(([label, amount]) => {
        const li = document.createElement("li");
        li.innerHTML = `<span>${label}</span><span>${amount}</span>`;
        ul.appendChild(li);
      });
      card.appendChild(ul);
      const note = document.createElement("p");
      note.className = "muted";
      note.textContent = "Expense profile equals interest plus amortization; liability roll-forward mirrors the schedule.";
      card.appendChild(note);
    } else {
      const lines = [
        ["Dr Lease expense (SL)", formatCurrency(expense)],
        ["Dr Lease liability", formatCurrency(principal)],
        ["Cr Cash", formatCurrency(payments)],
        ["Cr ROU asset amortization", formatCurrency(amortization)],
      ];
      lines.forEach(([label, amount]) => {
        const li = document.createElement("li");
        li.innerHTML = `<span>${label}</span><span>${amount}</span>`;
        ul.appendChild(li);
      });
      card.appendChild(ul);
      const note = document.createElement("p");
      note.className = "muted";
      note.textContent = "Operating lease expense stays straight-line; liability movement is payment minus interest.";
      card.appendChild(note);
    }
    cards.push(card);
  });

  selectors.journalEntries.innerHTML = "";
  if (cards.length === 0) {
    selectors.journalEntries.innerHTML = '<p class="muted">Add inputs above to see entries.</p>';
  } else {
    cards.forEach((c) => selectors.journalEntries.appendChild(c));
  }
}

function updateSummaries({ initialLiability, initialROU, straightLineExpense, totalPayments, periods }, config) {
  selectors.liabilityValue.textContent = formatCurrency(initialLiability);
  selectors.rouValue.textContent = formatCurrency(initialROU);
  selectors.paymentsValue.textContent = formatCurrency(totalPayments);
  const isOperating = config.leaseType === "operating";
  const displayedExpense = isOperating ? straightLineExpense : (periods ? initialROU / periods : 0);
  selectors.expenseValue.textContent = formatCurrency(displayedExpense);
  selectors.periodsLabel.textContent = config.paymentMode === "custom"
    ? `Custom schedule • ${periods} payments`
    : `${periods} periods • ${config.paymentsPerYear}/year • ${config.paymentTiming === "advance" ? "advance" : "arrears"}`;
  selectors.rouDetail.textContent = "Liability + direct costs − incentives";
  selectors.expenseDetail.textContent = isOperating
    ? "Straight-line lease expense per period"
    : "ROU amortization per period; interest shown in the schedule";
}

function buildCsv(schedule) {
  const headers = [
    "Period",
    "Date",
    "Begin Liability",
    "Cash Payment",
    "Interest",
    "Principal",
    "End Liability",
    "ROU Amortization",
    "End ROU Asset",
    "Expense Recognized",
  ];
  const rows = schedule.map((row) => [
    row.period,
    formatDate(row.date),
    round2(row.beginLiability),
    round2(row.payment),
    round2(row.interest),
    round2(row.principal),
    round2(row.endLiability),
    round2(row.amortization),
    round2(row.endROU),
    round2(row.expense),
  ]);
  const csv = [headers.join(","), ...rows.map((r) => r.join(","))].join("\n");
  return csv;
}

function triggerCsvDownload(schedule) {
  if (!schedule.length) return;
  const blob = new Blob([buildCsv(schedule)], { type: "text/csv" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = "lease-schedule.csv";
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

function calculateAndRender() {
  const config = parseInputs();
  const results = buildSchedule(config);
  renderSchedule(results.schedule);
  updateSummaries(results, config);
  buildYearlyEntries(results.schedule, config.leaseType);
  selectors.downloadCsv.onclick = () => triggerCsvDownload(results.schedule);
}

function attachListeners() {
  [
    selectors.paymentMode,
    selectors.leaseType,
    selectors.commencement,
    selectors.payment,
    selectors.increaseRate,
    selectors.termYears,
    selectors.paymentsPerYear,
    selectors.paymentTiming,
    selectors.discountRate,
    selectors.directCosts,
    selectors.incentives,
    selectors.customSchedule,
  ].forEach((el) => el.addEventListener("input", calculateAndRender));
  selectors.paymentMode.addEventListener("change", (e) => togglePaymentFields(e.target.value));
  selectors.runButton.addEventListener("click", calculateAndRender);
}

initDefaults();
togglePaymentFields(selectors.paymentMode.value);
attachListeners();
calculateAndRender();
