/**
 * Hermes Lakebed — Dashboard Plugin
 *
 * Single-capsule view model (like openspec): dropdown selector in toolbar,
 * one active capsule shown in detail below. Actions are icon buttons.
 *
 * Plain IIFE, no build step. Uses window.__HERMES_PLUGIN_SDK__.
 */
(function () {
  "use strict";

  var SDK = window.__HERMES_PLUGIN_SDK__;
  if (!SDK) return;
  var React = SDK.React;
  var h = React.createElement;
  var C = SDK.components;
  var Button = C.Button, Card = C.Card, CardContent = C.CardContent, Badge = C.Badge;
  var Input = C.Input, Label = C.Label, Select = C.Select, SelectOption = C.SelectOption;
  var Separator = C.Separator;
  var useState = SDK.hooks.useState, useEffect = SDK.hooks.useEffect;
  var useCallback = SDK.hooks.useCallback, useMemo = SDK.hooks.useMemo, useRef = SDK.hooks.useRef;
  var cn = SDK.utils.cn;
  var fetchJSON = SDK.fetchJSON;

  var BASE = "/api/plugins/lakebed";

  // ── API helpers ──────────────────────────────────────────────────────
  function apiErr(err) {
    var raw = err && err.message ? String(err.message) : String(err || "");
    var m = raw.match(/^(\d{3}):\s*([\s\S]*)$/);
    var body = m ? m[2] : raw;
    try { var p = JSON.parse(body); if (p && typeof p.detail === "string") return p.detail; } catch (e) {}
    return body || raw;
  }
  function getCapsules() { return fetchJSON(BASE + "/capsules"); }
  function addCapsule(name, path) {
    return fetchJSON(BASE + "/capsules", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name: name, path: path }) });
  }
  function removeCapsule(id) {
    return fetchJSON(BASE + "/capsules/" + encodeURIComponent(id), { method: "DELETE" });
  }
  function getCapsule(id) { return fetchJSON(BASE + "/capsules/" + encodeURIComponent(id)); }
  function triggerAction(id, body) {
    return fetchJSON(BASE + "/capsules/" + encodeURIComponent(id) + "/action", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  }
  function getLogs(id) { return fetchJSON(BASE + "/capsules/" + encodeURIComponent(id) + "/logs"); }
  function getDb(id, action) { return fetchJSON(BASE + "/capsules/" + encodeURIComponent(id) + "/db?action=" + (action || "list")); }
  function getInspect(id) { return fetchJSON(BASE + "/capsules/" + encodeURIComponent(id) + "/inspect"); }
  function getCliStatus() { return fetchJSON(BASE + "/cli-status"); }

  function fmtTime(ts) {
    if (!ts) return "—";
    var d = new Date(typeof ts === "number" ? ts * 1000 : ts);
    return d.toLocaleString();
  }
  function statusColor(s) {
    if (s === "deployed") return "default";
    if (s === "dev running") return "secondary";
    if (s === "error") return "destructive";
    if (s === "stopped") return "outline";
    return "outline";
  }

  // ── Icons ────────────────────────────────────────────────────────────
  function Icon(_ref) {
    var d = _ref.d, size = _ref.size;
    var s = size || 16;
    return h("svg", { width: s, height: s, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 2, strokeLinecap: "round", strokeLinejoin: "round", "aria-hidden": true },
      h("path", { d: d })
    );
  }
  var ICO = {
    refresh: "M21 2v6h-6M3 12a9 9 0 0 1 15-6.7L21 8M3 22v-6h6M21 12a9 9 0 0 1-15 6.7L3 16",
    plus: "M12 5v14M5 12h14",
    trash: "M3 6h18M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2M10 11v6M14 11v6",
    share: "M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8M16 6l-4-4-4 4M12 2v13",
    play: "M5 3l14 9-14 9V3z",
    stop: "M6 6h12v12H6z",
    search: "M11 17a6 6 0 1 0 0-12 6 6 0 0 0 0 12ZM21 21l-4.35-4.35",
    link: "M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71",
    chevronRight: "M9 18l6-6-6-6",
    chevronDown: "M6 9l6 6 6-6",
  };

  // ── Icon button helper ───────────────────────────────────────────────
  function IconButton(props) {
    return h("button", {
      className: "lb-icon-btn",
      onClick: props.onClick,
      title: props.title || "",
      disabled: props.disabled || false,
      "aria-label": props.title || "",
    }, h(Icon, { d: props.icon, size: props.size || 16 }));
  }

  // ── Register Dialog ──────────────────────────────────────────────────
  function RegisterDialog(props) {
    var name = useState(props.initialName || "");
    var path = useState(props.initialPath || "");
    var saving = useState(false);
    var err = useState(null);

    function save() {
      if (!name[0].trim() || !path[0].trim()) { err[1]("Name and path are required"); return; }
      saving[1](true); err[1](null);
      addCapsule(name[0].trim(), path[0].trim()).then(function (res) {
        saving[1](false);
        props.onClose(res && res.capsule ? res.capsule.id : null);
      }).catch(function (e) { saving[1](false); err[1](apiErr(e)); });
    }

    return h("div", { className: "lb-dialog-overlay" },
      h("div", { className: "lb-dialog" },
        h("h3", null, "Register Capsule"),
        err[0] ? h("p", { className: "lb-err" }, err[0]) : null,
        h("div", { className: "lb-field" },
          h(Label, null, "Name"),
          h(Input, { value: name[0], onChange: function (e) { name[1](e.target.value); }, placeholder: "my-capsule" })
        ),
        h("div", { className: "lb-field" },
          h(Label, null, "Directory Path"),
          h(Input, { value: path[0], onChange: function (e) { path[1](e.target.value); }, placeholder: "/home/user/capsules/my-capsule" })
        ),
        h("div", { className: "lb-dialog-actions" },
          h(Button, { variant: "outline", onClick: props.onClose }, "Cancel"),
          h(Button, { onClick: save, disabled: saving[0] }, saving[0] ? "Saving…" : "Register")
        )
      )
    );
  }

  // ── Toolbar ──────────────────────────────────────────────────────────
  function Toolbar(props) {
    var capsules = props.capsules, activeId = props.activeId, onSelect = props.onSelect;
    var onRefresh = props.onRefresh, onAdd = props.onAdd, onRemove = props.onRemove;
    var cliOk = props.cliOk;
    var active = capsules.find(function (c) { return c.id === activeId; });

    return h("div", { className: "lb-toolbar" },
      h(Label, { htmlFor: "lb-capsule" }, "Capsule"),
      h(Select, { id: "lb-capsule", value: activeId || "", onValueChange: onSelect },
        capsules.length === 0 ? h(SelectOption, { value: "" }, "—") : null,
        capsules.map(function (c) { return h(SelectOption, { key: c.id, value: c.id }, c.name + (c.status === "dev running" ? " (dev)" : c.hosted_url ? " (deployed)" : "")); })
      ),
      h(IconButton, { icon: ICO.refresh, onClick: onRefresh, title: "Refresh", disabled: capsules.length === 0 }),
      h("div", { className: "lb-toolbar-actions" },
        h(Badge, { variant: cliOk ? "default" : "destructive" }, cliOk ? "CLI ready" : "CLI missing"),
        h(IconButton, { icon: ICO.trash, onClick: onRemove, title: "Remove capsule", disabled: !active }),
        h(IconButton, { icon: ICO.plus, onClick: onAdd, title: "Register capsule" })
      )
    );
  }

  // ── Capsule Detail (single active view) ──────────────────────────────
  function CapsuleDetail(props) {
    var c = props.capsule;
    var busy = props.busy;
    var tab = useState("jobs");
    var data = useState(null);
    var loading = useState(false);

    useEffect(function () {
      if (tab[0] === "jobs") {
        loading[1](true);
        getCapsule(c.id).then(function (r) { data[1](r); loading[1](false); }).catch(function () { loading[1](false); });
      } else if (tab[0] === "logs") {
        loading[1](true);
        getLogs(c.id).then(function (r) { data[1](r); loading[1](false); }).catch(function () { loading[1](false); });
      } else if (tab[0] === "db") {
        loading[1](true);
        getDb(c.id, "list").then(function (r) { data[1](r); loading[1](false); }).catch(function () { loading[1](false); });
      } else if (tab[0] === "inspect") {
        loading[1](true);
        getInspect(c.id).then(function (r) { data[1](r); loading[1](false); }).catch(function () { loading[1](false); });
      } else if (tab[0] === "limits") {
        loading[1](false); data[1](null);
      }
    }, [tab[0], c.id, c.last_deploy]);

    var devRunning = c.status === "dev running";
    var hasUrl = Boolean(c.hosted_url);

    function act(action, extra) {
      props.onAction(c.id, Object.assign({ action: action }, extra || {}));
    }

    return h("div", { className: "lb-detail" },
      // Header row: name, path, status badge
      h("div", { className: "lb-detail-head" },
        h("div", { className: "lb-detail-info" },
          h("span", { className: "lb-detail-name" }, c.name),
          h("span", { className: "lb-detail-path" }, c.path)
        ),
        h(Badge, { variant: statusColor(c.status) }, c.status)
      ),

      // Deploy info
      c.hosted_url ? h("div", { className: "lb-detail-row" },
        h("span", { className: "lb-detail-label" }, "URL"),
        h("a", { href: c.hosted_url, target: "_blank", rel: "noopener", className: "lb-link" }, c.hosted_url)
      ) : null,
      c.expires_at ? h("div", { className: "lb-detail-row" },
        h("span", { className: "lb-detail-label" }, "Expires"),
        h("span", null, fmtTime(c.expires_at))
      ) : null,
      c.claim_url ? h("div", { className: "lb-detail-row" },
        h("span", { className: "lb-detail-label" }, "Claim"),
        h("a", { href: c.claim_url, target: "_blank", rel: "noopener", className: "lb-link" }, "Claim deploy →")
      ) : null,
      c.dev_port ? h("div", { className: "lb-detail-row" },
        h("span", { className: "lb-detail-label" }, "Dev"),
        h("span", null, "http://localhost:" + c.dev_port + (devRunning ? "" : " (stopped)"))
      ) : null,

      // Action icons
      h("div", { className: "lb-detail-actions" },
        // Deploy (share icon) — disabled if already has URL
        h(IconButton, {
          icon: ICO.share, title: hasUrl ? "Already deployed" : "Deploy to Lakebed",
          disabled: busy || hasUrl,
          onClick: function () { act("deploy"); },
        }),
        // Dev (play/stop)
        devRunning
          ? h(IconButton, { icon: ICO.stop, title: "Stop dev server", disabled: busy, onClick: function () { act("stop"); } })
          : h(IconButton, { icon: ICO.play, title: "Start dev server", disabled: busy, onClick: function () { act("dev"); } }),
        // Inspect (magnifying glass)
        h(IconButton, { icon: ICO.search, title: "Inspect hosted deploy", disabled: busy, onClick: function () { act("inspect"); } }),
        // Claim (chain link)
        h(IconButton, { icon: ICO.link, title: "Claim deploy", disabled: busy || !c.deploy_id, onClick: function () { act("claim"); } })
      ),

      // Tabs
      h("div", { className: "lb-tabs" },
        h(Button, { size: "sm", variant: tab[0] === "jobs" ? "default" : "ghost", onClick: function () { tab[1]("jobs"); } }, "Jobs"),
        h(Button, { size: "sm", variant: tab[0] === "logs" ? "default" : "ghost", onClick: function () { tab[1]("logs"); } }, "Logs"),
        h(Button, { size: "sm", variant: tab[0] === "db" ? "default" : "ghost", onClick: function () { tab[1]("db"); } }, "Database"),
        h(Button, { size: "sm", variant: tab[0] === "inspect" ? "default" : "ghost", onClick: function () { tab[1]("inspect"); } }, "Inspect"),
        c.limits ? h(Button, { size: "sm", variant: tab[0] === "limits" ? "default" : "ghost", onClick: function () { tab[1]("limits"); } }, "Limits") : null
      ),

      // Tab content
      loading[0] ? h("p", { className: "lb-muted" }, "Loading…") :
      tab[0] === "jobs" ? h(JobList, { data: data[0] }) :
      tab[0] === "logs" ? h(LogView, { data: data[0] }) :
      tab[0] === "db" ? h(DbView, { data: data[0], capsuleId: c.id }) :
      tab[0] === "inspect" ? h(InspectView, { data: data[0] }) :
      tab[0] === "limits" ? h(LimitsView, { capsule: c }) : null
    );
  }

  function JobList(props) {
    var jobs = (props.data && props.data.jobs) || [];
    if (!jobs.length) return h("p", { className: "lb-muted" }, "No jobs yet.");
    return h("div", { className: "lb-jobs" },
      jobs.map(function (j) {
        return h("div", { key: j.id, className: "lb-job" },
          h("div", { className: "lb-job-head" },
            h(Badge, { variant: j.status === "done" ? "default" : j.status === "failed" ? "destructive" : "outline" }, j.status),
            h("span", { className: "lb-job-action" }, j.action),
            h("span", { className: "lb-meta-time" }, fmtTime(j.created_at))
          ),
          j.error ? h("p", { className: "lb-err lb-err-sm" }, j.error) : null,
          j.result && j.result.url ? h("a", { href: j.result.url, target: "_blank", rel: "noopener", className: "lb-link" }, j.result.url) : null
        );
      })
    );
  }

  function LogView(props) {
    var d = props.data;
    if (!d || !d.ok) return h("p", { className: "lb-err" }, (d && d.error) || (d && d.stderr) || "Failed to fetch logs");
    var entries = d.entries || d.logs || [];
    if (typeof entries === "string") {
      try { entries = JSON.parse(entries); } catch (e) { return h("pre", { className: "lb-pre lb-pre-scroll" }, entries); }
    }
    if (!Array.isArray(entries) || entries.length === 0) return h("p", { className: "lb-muted" }, "No log entries.");
    return h("div", { className: "lb-log-list" },
      entries.map(function (entry, i) {
        if (typeof entry === "string") return h("div", { key: i, className: "lb-log-entry" }, entry);
        var ts = entry.at || entry.timestamp || entry.time;
        var dataStr = entry.data ? JSON.stringify(entry.data) : "";
        return h("div", { key: i, className: "lb-log-entry" },
          entry.level ? h(Badge, { variant: entry.level === "error" ? "destructive" : "outline" }, entry.level) : null,
          ts ? h("span", { className: "lb-meta-time" }, ts) : null,
          entry.message ? h("span", null, entry.message) : null,
          dataStr ? h("span", { className: "lb-log-data" }, dataStr) : null
        );
      })
    );
  }

  var ROW_CAP = 50;

  function DbView(props) {
    var d = props.data;
    var capsuleId = props.capsuleId;
    if (!d || !d.ok) return h("p", { className: "lb-err" }, (d && d.error) || (d && d.stderr) || "Failed to fetch database");
    
    // List mode: show table names
    var rawTables = d.tables || d.output;
    if (rawTables && typeof rawTables === "string") {
      try { rawTables = JSON.parse(rawTables); } catch (e) {}
    }
    
    // If we got a list (array of names), show progressive disclosure
    if (Array.isArray(rawTables)) {
      return h(DbListView, { tableNames: rawTables, capsuleId: capsuleId });
    }
    
    // If we got a dump (object with table→rows), show it
    if (rawTables && typeof rawTables === "object") {
      return h(DbDumpView, { tables: rawTables });
    }
    
    return h("pre", { className: "lb-pre" }, JSON.stringify(d, null, 2));
  }

  function DbListView(props) {
    var tableNames = props.tableNames || [];
    var capsuleId = props.capsuleId;
    var expanded = useState(null); // which table is expanded
    var dumpCache = useState({}); // cached dump results
    var loadingTable = useState(null);
    var showAll = useState(false); // show all rows or cap

    if (tableNames.length === 0) return h("p", { className: "lb-muted" }, "No tables.");

    function loadTable(tname) {
      if (dumpCache[0][tname]) {
        expanded[1](expanded[0] === tname ? null : tname);
        return;
      }
      loadingTable[1](tname);
      getDb(capsuleId, "dump").then(function (r) {
        var tables = r.tables || r.output;
        if (typeof tables === "string") { try { tables = JSON.parse(tables); } catch (e) {} }
        if (tables && typeof tables === "object") {
          var cache = Object.assign({}, dumpCache[0]);
          Object.keys(tables).forEach(function (k) { cache[k] = tables[k]; });
          dumpCache[1](cache);
        }
        loadingTable[1](null);
        expanded[1](tname);
        showAll[1](false);
      }).catch(function () { loadingTable[1](null); });
    }

    return h("div", { className: "lb-db-list" },
      tableNames.map(function (tname) {
        var rows = dumpCache[0][tname];
        var isOpen = expanded[0] === tname;
        var isLoading = loadingTable[0] === tname;
        var rowCount = Array.isArray(rows) ? rows.length : 0;
        var displayRows = showAll[0] ? rows : (rows || []).slice(0, ROW_CAP);
        var truncated = rowCount > ROW_CAP && !showAll[0];

        return h("div", { key: tname, className: "lb-db-table" },
          h("div", { className: "lb-db-table-head", onClick: function () { loadTable(tname); } },
            h(Icon, { d: isOpen ? ICO.chevronDown : ICO.chevronRight, size: 14 }),
            h("span", { className: "lb-db-table-name" }, tname),
            isLoading ? h("span", { className: "lb-muted" }, "loading…") :
              rowCount > 0 ? h(Badge, { variant: "outline" }, rowCount + " rows") : null
          ),
          isOpen && rows ? (rowCount === 0
            ? h("p", { className: "lb-muted lb-db-table-body" }, "Empty table")
            : h("div", { className: "lb-db-table-body" },
              h("table", { className: "lb-db-table-rows" },
                h("thead", null, h("tr", null, Object.keys(rows[0]).map(function (k) { return h("th", { key: k }, k); }))),
                h("tbody", null, displayRows.map(function (row, i) {
                  return h("tr", { key: i }, Object.values(row).map(function (v, j) {
                    var cellText = v === null ? "null" : String(v);
                    if (cellText.length > 60) cellText = cellText.slice(0, 57) + "…";
                    return h("td", { key: j, title: String(v) }, cellText);
                  }));
                }))
              ),
              truncated ? h("div", { className: "lb-db-truncated" },
                h("span", { className: "lb-muted" }, "Showing " + ROW_CAP + " of " + rowCount),
                h(Button, { size: "sm", variant: "ghost", onClick: function () { showAll[1](true); } }, "Show all")
              ) : null
            )
          ) : null
        );
      })
    );
  }

  function DbDumpView(props) {
    var tables = props.tables;
    var tableNames = Object.keys(tables);
    if (tableNames.length === 0) return h("p", { className: "lb-muted" }, "No tables.");
    return h("div", null,
      tableNames.map(function (tname) {
        var rows = tables[tname];
        return h("div", { key: tname, className: "lb-db-table" },
          h("div", { className: "lb-db-table-head" },
            h("span", { className: "lb-db-table-name" }, tname),
            h(Badge, { variant: "outline" }, (Array.isArray(rows) ? rows.length : 0) + " rows")
          ),
          rows && rows.length > 0 ? h("table", { className: "lb-db-table-rows" },
            h("thead", null, h("tr", null, Object.keys(rows[0]).map(function (k) { return h("th", { key: k }, k); }))),
            h("tbody", null, rows.slice(0, ROW_CAP).map(function (row, i) {
              return h("tr", { key: i }, Object.values(row).map(function (v, j) {
                var cellText = v === null ? "null" : String(v);
                if (cellText.length > 60) cellText = cellText.slice(0, 57) + "…";
                return h("td", { key: j, title: String(v) }, cellText);
              }));
            }))
          ) : h("p", { className: "lb-muted" }, "Empty table")
        );
      })
    );
  }

  function InspectView(props) {
    var d = props.data;
    if (!d || !d.ok) return h("p", { className: "lb-err" }, (d && d.error) || (d && d.stderr) || "Failed to inspect");
    return h("div", { className: "lb-inspect" },
      d.name ? h("div", { className: "lb-inspect-row" }, h("span", { className: "lb-inspect-label" }, "Name"), h("span", null, d.name)) : null,
      d.deployId ? h("div", { className: "lb-inspect-row" }, h("span", { className: "lb-inspect-label" }, "Deploy ID"), h("span", null, d.deployId)) : null,
      d.inspectPolicy ? h("div", { className: "lb-inspect-row" }, h("span", { className: "lb-inspect-label" }, "Policy"), h(Badge, { variant: d.inspectPolicy === "private" ? "default" : "outline" }, d.inspectPolicy)) : null,
      d.expiresAt ? h("div", { className: "lb-inspect-row" }, h("span", { className: "lb-inspect-label" }, "Expires"), h("span", null, fmtTime(d.expiresAt))) : null,
      d.endpoints && d.endpoints.length ? h("div", { className: "lb-inspect-section" },
        h("span", { className: "lb-inspect-label" }, "Endpoints"),
        d.endpoints.map(function (ep, i) {
          return h("div", { key: i, className: "lb-inspect-row" },
            h(Badge, { variant: "outline" }, ep.method),
            h("span", { className: "lb-inspect-path" }, ep.path),
            ep.name ? h("span", { className: "lb-muted" }, ep.name) : null
          );
        })
      ) : null,
      d.mutations && d.mutations.length ? h("div", { className: "lb-inspect-section" },
        h("span", { className: "lb-inspect-label" }, "Mutations"),
        d.mutations.map(function (m, i) { return h("div", { key: i, className: "lb-inspect-row" }, h("span", { className: "lb-inspect-path" }, m.name || m)); })
      ) : null,
      d.queries && d.queries.length ? h("div", { className: "lb-inspect-section" },
        h("span", { className: "lb-inspect-label" }, "Queries"),
        d.queries.map(function (q, i) { return h("div", { key: i, className: "lb-inspect-row" }, h("span", { className: "lb-inspect-path" }, q.name || q)); })
      ) : null
    );
  }

  function LimitsView(props) {
    var c = props.capsule;
    var limits = c.limits;
    if (!limits) return h("p", { className: "lb-muted" }, "No limits data. Run inspect to fetch.");
    return h("div", { className: "lb-inspect" },
      Object.keys(limits).map(function (key) {
        var val = limits[key];
        if (typeof val === "number" && val > 1024) val = (val / 1024).toFixed(1) + "K";
        return h("div", { key: key, className: "lb-inspect-row" },
          h("span", { className: "lb-inspect-label" }, key),
          h("span", null, String(val))
        );
      })
    );
  }

  // ── Main Page ────────────────────────────────────────────────────────
  function LakebedPage() {
    var capsules = useState([]);
    var loading = useState(true);
    var err = useState(null);
    var cliOk = useState(true);
    var showDlg = useState(false);
    var busyId = useState(null);
    var activeId = useState(null);

    function load() {
      loading[1](true);
      Promise.all([getCapsules(), getCliStatus()]).then(function (results) {
        var caps = results[0].capsules || [];
        capsules[1](caps);
        cliOk[1](results[1].available);
        loading[1](false);
        // Keep activeId or pick first
        if (!activeId[0] && caps.length > 0) activeId[1](caps[0].id);
      }).catch(function (e) { err[1](apiErr(e)); loading[1](false); });
    }

    useEffect(function () { load(); }, []);

    function onAction(capsuleId, body) {
      busyId[1](capsuleId);
      err[1](null);
      triggerAction(capsuleId, body).then(function () {
        busyId[1](null);
        load();
      }).catch(function (e) { busyId[1](null); err[1](apiErr(e)); load(); });
    }

    function onRemove() {
      if (!activeId[0]) return;
      var c = capsules[0].find(function (x) { return x.id === activeId[0]; });
      if (!c) return;
      if (!window.confirm("Remove '" + c.name + "' from registry? (local files are not deleted)")) return;
      removeCapsule(activeId[0]).then(function () {
        activeId[1](null);
        load();
      }).catch(function (e) { err[1](apiErr(e)); });
    }

    function onSelect(id) { activeId[1](id ? Number(id) : null); }

    var active = capsules[0].find(function (c) { return c.id === activeId[0]; });

    if (loading[0]) return h("div", { className: "lb-page lb-loading" }, "Loading…");

    return h("div", { className: "lb-page" },
      h(Toolbar, {
        capsules: capsules[0], activeId: activeId[0], onSelect: onSelect,
        onRefresh: function () { load(); }, onAdd: function () { showDlg[1](true); },
        onRemove: onRemove, cliOk: cliOk[0],
      }),
      err[0] ? h("p", { className: "lb-err" }, err[0]) : null,
      capsules[0].length === 0 ? h("div", { className: "lb-empty" },
        h("p", null, "No capsules registered."),
        h(Button, { onClick: function () { showDlg[1](true); } }, h(Icon, { d: ICO.plus, size: 14 }), " Register your first capsule")
      ) : null,
      active ? h(CapsuleDetail, { capsule: active, busy: busyId[0] === active.id, onAction: onAction }) : null,
      showDlg[0] ? h(RegisterDialog, {
        onClose: function (newId) { showDlg[1](false); load(); if (newId) activeId[1](newId); },
      }) : null
    );
  }

  // ── Register ─────────────────────────────────────────────────────────
  if (window.__HERMES_PLUGINS__ && window.__HERMES_PLUGINS__.register) {
    window.__HERMES_PLUGINS__.register("lakebed", LakebedPage);
  }
})();
