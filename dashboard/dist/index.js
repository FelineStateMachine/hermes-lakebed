/**
 * Hermes Lakebed — Dashboard Plugin
 *
 * Manage Lakebed capsules — register, deploy, inspect, view logs/database,
 * and trigger CLI actions from the dashboard. Actions execute via the
 * plugin's tool layer against the Lakebed CLI.
 *
 * Plain IIFE, no build step. Uses window.__HERMES_PLUGIN_SDK__ for React +
 * shadcn primitives. Mirrors the openspec dashboard plugin pattern.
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

  // ── Register Dialog ──────────────────────────────────────────────────
  function RegisterDialog(props) {
    var name = useState(props.initialName || "");
    var path = useState(props.initialPath || "");
    var saving = useState(false);
    var err = useState(null);

    function save() {
      if (!name[0].trim() || !path[0].trim()) { err[1]("Name and path are required"); return; }
      saving[1](true); err[1](null);
      addCapsule(name[0].trim(), path[0].trim()).then(function () {
        saving[1](false); props.onClose();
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

  // ── Capsule Card ─────────────────────────────────────────────────────
  function CapsuleCard(props) {
    var c = props.capsule;
    var busy = props.busyId === c.id;
    var expanded = props.expandedId === c.id;
    var devRunning = c.status === "dev running";

    function act(action, extra) {
      props.onAction(c.id, Object.assign({ action: action }, extra || {}));
    }

    return h(Card, { className: "lb-card" },
      h(CardContent, null,
        h("div", { className: "lb-card-head" },
          h("div", { className: "lb-card-info" },
            h("span", { className: "lb-card-name", onClick: function () { props.onExpand(c.id); } }, c.name),
            h("span", { className: "lb-card-path" }, c.path)
          ),
          h(Badge, { variant: statusColor(c.status) }, c.status)
        ),
        h("div", { className: "lb-card-meta" },
          c.hosted_url ? h("a", { href: c.hosted_url, target: "_blank", rel: "noopener", className: "lb-link" }, c.hosted_url) : null,
          c.last_deploy ? h("span", { className: "lb-meta-time" }, "Deployed: " + fmtTime(c.last_deploy)) : null,
          c.expires_at ? h("span", { className: "lb-meta-time" }, "Expires: " + fmtTime(c.expires_at)) : null
        ),
        c.claim_url ? h("div", { className: "lb-card-meta" },
          h("a", { href: c.claim_url, target: "_blank", rel: "noopener", className: "lb-link lb-link-sm" }, "Claim deploy →")
        ) : null,
        h("div", { className: "lb-card-actions" },
          h(Button, { size: "sm", variant: "default", disabled: busy, onClick: function () { act("deploy"); } }, busy ? "…" : "Deploy"),
          devRunning
            ? h(Button, { size: "sm", variant: "destructive", disabled: busy, onClick: function () { act("stop"); } }, "Stop Dev")
            : h(Button, { size: "sm", variant: "outline", disabled: busy, onClick: function () { act("dev"); } }, "Dev"),
          h(Button, { size: "sm", variant: "outline", disabled: busy, onClick: function () { act("inspect"); } }, "Inspect"),
          h(Button, { size: "sm", variant: "ghost", disabled: busy, onClick: function () { act("claim"); } }, "Claim"),
          h(Button, { size: "sm", variant: "ghost", disabled: busy, onClick: function () { props.onExpand(c.id); } }, expanded ? "Hide" : "Details"),
          h(Button, { size: "sm", variant: "ghost", onClick: function () { props.onRemove(c.id); } }, "Remove")
        ),
        expanded ? h(CapsuleDetail, { capsule: c, onAction: act, busy: busy }) : null
      )
    );
  }

  // ── Capsule Detail (expanded) ────────────────────────────────────────
  function CapsuleDetail(props) {
    var c = props.capsule;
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
        getDb(c.id, "dump").then(function (r) { data[1](r); loading[1](false); }).catch(function () { loading[1](false); });
      } else if (tab[0] === "inspect") {
        loading[1](true);
        getInspect(c.id).then(function (r) { data[1](r); loading[1](false); }).catch(function () { loading[1](false); });
      }
    }, [tab[0], c.id]);

    return h("div", { className: "lb-detail" },
      h("div", { className: "lb-tabs" },
        h(Button, { size: "sm", variant: tab[0] === "jobs" ? "default" : "ghost", onClick: function () { tab[1]("jobs"); } }, "Jobs"),
        h(Button, { size: "sm", variant: tab[0] === "logs" ? "default" : "ghost", onClick: function () { tab[1]("logs"); } }, "Logs"),
        h(Button, { size: "sm", variant: tab[0] === "db" ? "default" : "ghost", onClick: function () { tab[1]("db"); } }, "Database"),
        h(Button, { size: "sm", variant: tab[0] === "inspect" ? "default" : "ghost", onClick: function () { tab[1]("inspect"); } }, "Inspect"),
        c.limits ? h(Button, { size: "sm", variant: tab[0] === "limits" ? "default" : "ghost", onClick: function () { tab[1]("limits"); } }, "Limits") : null
      ),
      loading[0] ? h("p", { className: "lb-muted" }, "Loading…") :
      tab[0] === "jobs" ? h(JobList, { data: data[0] }) :
      tab[0] === "logs" ? h(LogView, { data: data[0] }) :
      tab[0] === "db" ? h(DbView, { data: data[0] }) :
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
        return h("div", { key: i, className: "lb-log-entry" },
          entry.level ? h(Badge, { variant: entry.level === "error" ? "destructive" : "outline" }, entry.level) : null,
          entry.timestamp ? h("span", { className: "lb-meta-time" }, entry.timestamp) : null,
          entry.message ? h("span", null, entry.message) : h("span", null, JSON.stringify(entry))
        );
      })
    );
  }

  function DbView(props) {
    var d = props.data;
    if (!d || !d.ok) return h("p", { className: "lb-err" }, (d && d.error) || (d && d.stderr) || "Failed to fetch database");
    var tables = d.tables;
    if (!tables) return h("pre", { className: "lb-pre" }, JSON.stringify(d, null, 2));
    if (typeof tables === "string") {
      try { tables = JSON.parse(tables); } catch (e) { return h("pre", { className: "lb-pre" }, tables); }
    }
    var tableNames = Object.keys(tables || {});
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
            h("tbody", null, rows.map(function (row, i) {
              return h("tr", { key: i }, Object.values(row).map(function (v, j) { return h("td", { key: j }, String(v)); }));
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
    var expandedId = useState(null);

    function load() {
      loading[1](true);
      Promise.all([getCapsules(), getCliStatus()]).then(function (results) {
        capsules[1](results[0].capsules || []);
        cliOk[1](results[1].available);
        loading[1](false);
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

    function onRemove(capsuleId) {
      var c = capsules[0].find(function (x) { return x.id === capsuleId; });
      if (!c) return;
      if (!window.confirm("Remove '" + c.name + "' from registry? (local files are not deleted)")) return;
      removeCapsule(capsuleId).then(function () { load(); }).catch(function (e) { err[1](apiErr(e)); });
    }

    function onExpand(id) { expandedId[1](expandedId[0] === id ? null : id); }

    if (loading[0]) return h("div", { className: "lb-page lb-loading" }, "Loading…");

    return h("div", { className: "lb-page" },
      h("div", { className: "lb-header" },
        h("h2", null, "Lakebed Capsules"),
        h("div", { className: "lb-header-actions" },
          h(Badge, { variant: cliOk[0] ? "default" : "destructive" }, cliOk[0] ? "CLI: available" : "CLI: not found"),
          h(Button, { size: "sm", variant: "outline", onClick: function () { load(); } }, "Refresh"),
          h(Button, { size: "sm", onClick: function () { showDlg[1](true); } }, "+ Register")
        )
      ),
      err[0] ? h("p", { className: "lb-err" }, err[0]) : null,
      capsules[0].length === 0 ? h("div", { className: "lb-empty" },
        h("p", null, "No capsules registered."),
        h(Button, { onClick: function () { showDlg[1](true); } }, "Register your first capsule")
      ) : null,
      h("div", { className: "lb-capsule-list" },
        capsules[0].map(function (c) {
          return h(CapsuleCard, {
            key: c.id, capsule: c, busyId: busyId[0], expandedId: expandedId[0],
            onAction: onAction, onRemove: onRemove, onExpand: onExpand,
          });
        })
      ),
      showDlg[0] ? h(RegisterDialog, { onClose: function () { showDlg[1](false); load(); } }) : null
    );
  }

  // ── Register ─────────────────────────────────────────────────────────
  if (window.__HERMES_PLUGINS__ && window.__HERMES_PLUGINS__.register) {
    window.__HERMES_PLUGINS__.register("lakebed", LakebedPage);
  }
})();
