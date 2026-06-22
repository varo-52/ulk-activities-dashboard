const TABLE_INDEXED = "activities_indexed";
const TABLE_NON_INDEXED = "activities_non_indexed";

let lastSearchQuery = "";

function $(id) {
  return document.getElementById(id);
}

function escapeHtml(str) {
  const div = document.createElement("div");
  div.textContent = str ?? "";
  return div.innerHTML;
}

function escapeAttr(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function formatBudget(value) {
  return Number(value).toLocaleString(undefined, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

function showToast(message, isError = false) {
  const toast = $("toast");
  toast.textContent = message;
  toast.classList.toggle("error", isError);
  toast.classList.remove("hidden");

  clearTimeout(showToast._timer);
  showToast._timer = setTimeout(() => toast.classList.add("hidden"), 3500);
}

async function apiFetch(url, options = {}) {
  const response = await fetch(url, options);
  const data = await response.json().catch(() => ({}));

  if (!response.ok) {
    throw new Error(data.error || data.message || `Request failed (${response.status})`);
  }

  return data;
}

async function checkHealth() {
  const dot = $("db-status-dot");
  const text = $("db-status-text");

  try {
    const data = await apiFetch("/api/health");
    dot.className = "status-dot connected";
    text.textContent = `Connected · ${data.database}`;
  } catch (error) {
    dot.className = "status-dot error";
    text.textContent = "Database offline";
    showToast(error.message, true);
  }
}

async function loadStats() {
  const data = await apiFetch("/api/stats");
  $("count-indexed").textContent = data.indexed.toLocaleString();
  $("count-non-indexed").textContent = data.non_indexed.toLocaleString();
  $("count-total").textContent = data.total.toLocaleString();
}

async function runSearch() {
  const query = $("search-input").value.trim();
  if (!query) {
    showToast("Enter an activity name to search", true);
    return;
  }

  const btn = $("search-btn");
  btn.disabled = true;
  btn.textContent = "Searching…";

  try {
    const data = await apiFetch(`/api/search?q=${encodeURIComponent(query)}`);
    lastSearchQuery = query;

    renderPerformance(data);
    renderResults(data);

    $("performance").classList.remove("hidden");
    $("results").classList.remove("hidden");
    $("results-summary").textContent = `Results for "${query}" — side-by-side comparison`;
  } catch (error) {
    showToast(error.message, true);
  } finally {
    btn.disabled = false;
    btn.textContent = "Search Both Tables";
  }
}

function renderPerformance(data) {
  const indexedMs = data.indexed.elapsed_ms;
  const nonIndexedMs = data.non_indexed.elapsed_ms;
  const maxMs = Math.max(indexedMs, nonIndexedMs, 0.001);

  $("metric-indexed-time").textContent = `${indexedMs.toFixed(3)} ms`;
  $("metric-non-indexed-time").textContent = `${nonIndexedMs.toFixed(3)} ms`;
  $("metric-speedup").textContent = data.speedup ? `${data.speedup}×` : "—";
  $("metric-improvement").textContent =
    data.improvement_pct != null ? `${data.improvement_pct}%` : "—";

  $("bar-indexed").style.width = `${(indexedMs / maxMs) * 100}%`;
  $("bar-non-indexed").style.width = `${(nonIndexedMs / maxMs) * 100}%`;
  $("bar-indexed-label").textContent = `${indexedMs.toFixed(3)} ms`;
  $("bar-non-indexed-label").textContent = `${nonIndexedMs.toFixed(3)} ms`;
}

function buildResultRow(row, table) {
  return `
    <tr>
      <td>${row.id}</td>
      <td>${escapeHtml(row.activity_name)}</td>
      <td>${escapeHtml(row.organizer)}</td>
      <td>${escapeHtml(row.location)}</td>
      <td>${escapeHtml(row.category)}</td>
      <td>${escapeHtml(row.activity_date)}</td>
      <td>${formatBudget(row.budget)}</td>
      <td>
        <div class="action-btns">
          <button
            class="btn btn-secondary btn-sm btn-edit"
            data-table="${table}"
            data-id="${row.id}"
            data-activity-name="${escapeAttr(row.activity_name)}"
            data-organizer="${escapeAttr(row.organizer)}"
            data-location="${escapeAttr(row.location)}"
            data-category="${escapeAttr(row.category)}"
            data-budget="${row.budget}"
          >Edit</button>
          <button
            class="btn btn-danger btn-sm btn-delete"
            data-table="${table}"
            data-id="${row.id}"
            data-activity-name="${escapeAttr(row.activity_name)}"
          >Delete</button>
        </div>
      </td>
    </tr>
  `;
}

function renderResultsTable(tbodyId, rows, table, metaId, timing) {
  const tbody = $(tbodyId);
  $(metaId).textContent = `${rows.length} result(s) · ${timing.toFixed(3)} ms`;

  if (!rows.length) {
    tbody.innerHTML = `<tr><td colspan="8" class="empty-cell">No records found</td></tr>`;
    return;
  }

  tbody.innerHTML = rows.map((row) => buildResultRow(row, table)).join("");
  bindRowActions(tbody);
}

function renderResults(data) {
  renderResultsTable(
    "indexed-results-body",
    data.indexed.rows,
    TABLE_INDEXED,
    "indexed-result-meta",
    data.indexed.elapsed_ms
  );
  renderResultsTable(
    "non-indexed-results-body",
    data.non_indexed.rows,
    TABLE_NON_INDEXED,
    "non-indexed-result-meta",
    data.non_indexed.elapsed_ms
  );
}

function bindRowActions(container) {
  container.querySelectorAll(".btn-edit").forEach((btn) => {
    btn.addEventListener("click", () => openEditModal(btn.dataset));
  });

  container.querySelectorAll(".btn-delete").forEach((btn) => {
    btn.addEventListener("click", () => openDeleteModal(btn.dataset));
  });
}

function openEditModal(data) {
  $("edit-id").value = data.id;
  $("edit-table").value = data.table;
  $("edit-activity-name").value = data.activityName;
  $("edit-organizer").value = data.organizer;
  $("edit-location").value = data.location;
  $("edit-category").value = data.category;
  $("edit-budget").value = data.budget;
  $("edit-modal").classList.remove("hidden");
}

function closeEditModal() {
  $("edit-modal").classList.add("hidden");
  $("edit-form").reset();
}

function openDeleteModal(data) {
  $("delete-id").value = data.id;
  $("delete-table").value = data.table;
  const tableLabel = data.table === TABLE_INDEXED ? "indexed" : "non-indexed";
  $("delete-message").textContent =
    `Delete "${data.activityName}" (ID ${data.id}) from the ${tableLabel} table? This action cannot be undone.`;
  $("delete-modal").classList.remove("hidden");
}

function closeDeleteModal() {
  $("delete-modal").classList.add("hidden");
}

async function saveEdit(event) {
  event.preventDefault();

  const id = $("edit-id").value;
  const table = $("edit-table").value;
  const payload = {
    table,
    activity_name: $("edit-activity-name").value.trim(),
    organizer: $("edit-organizer").value.trim(),
    location: $("edit-location").value.trim(),
    category: $("edit-category").value.trim(),
    budget: parseFloat($("edit-budget").value),
  };

  try {
    await apiFetch(`/api/activities/${id}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });

    closeEditModal();
    showToast("Activity updated successfully");

    if (lastSearchQuery) {
      $("search-input").value = payload.activity_name;
      await runSearch();
    }

    await loadStats();
  } catch (error) {
    showToast(error.message, true);
  }
}

async function confirmDelete() {
  const id = $("delete-id").value;
  const table = $("delete-table").value;

  try {
    await apiFetch(`/api/activities/${id}?table=${encodeURIComponent(table)}`, {
      method: "DELETE",
    });

    closeDeleteModal();
    showToast("Activity deleted successfully");

    if (lastSearchQuery) {
      await runSearch();
    }

    await loadStats();
  } catch (error) {
    showToast(error.message, true);
  }
}

function initEventListeners() {
  $("search-btn").addEventListener("click", runSearch);
  $("search-input").addEventListener("keydown", (event) => {
    if (event.key === "Enter") runSearch();
  });

  $("refresh-stats-btn").addEventListener("click", async () => {
    try {
      await loadStats();
      await checkHealth();
      showToast("Statistics refreshed");
    } catch (error) {
      showToast(error.message, true);
    }
  });

  $("edit-form").addEventListener("submit", saveEdit);
  $("edit-cancel-btn").addEventListener("click", closeEditModal);
  $("edit-modal-close").addEventListener("click", closeEditModal);

  $("delete-cancel-btn").addEventListener("click", closeDeleteModal);
  $("delete-modal-close").addEventListener("click", closeDeleteModal);
  $("delete-confirm-btn").addEventListener("click", confirmDelete);

  document.querySelectorAll(".modal-overlay").forEach((overlay) => {
    overlay.addEventListener("click", (event) => {
      if (event.target === overlay) {
        overlay.classList.add("hidden");
      }
    });
  });
}

async function init() {
  initEventListeners();

  try {
    await checkHealth();
    await loadStats();
  } catch (error) {
    showToast(error.message, true);
  }
}

init();
