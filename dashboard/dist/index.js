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
  function getLogs(id, port) { return fetchJSON(BASE + "/capsules/" + encodeURIComponent(id) + "/logs?port=" + (port || 3000)); }
  function getDb(id, port, action) { return fetchJSON(BASE + "/capsules/" + encodeURIComponent(id) + "/db?port=" + (port || 3000) + "&action=" + (action || "list")); }
  function getCliStatus() { return fetchJSON(BASE + "/cli-status"); }

  function fmtTime(ts) {
    if (!ts) return "—";
    var d = new Date(ts * 1000);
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
          c.last_deploy ? h("span", { className: "lb-meta-time" }, "Last deploy: " + fmtTime(c.last_deploy)) : null
        ),
        h("div", { className: "lb-card-actions" },
          h(Button, { size: "sm", variant: "default", disabled: busy, onClick: function () { act("deploy"); } }, busy ? "…" : "Deploy"),
          h(Button, { size: "sm", variant: "outline", disabled: busy, onClick: function () { act("dev"); } }, "Dev"),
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
      if (tab[0] === "jobs" && props.capsule.id) {
        loading[1](true);
        getCapsule(c.id).then(function (r) { data[1](r); loading[1](false); }).catch(function () { loading[1](false); });
      } else if (tab[0] === "logs") {
        loading[1](true);
        getLogs(c.id, 3000).then(function (r) { data[1](r); loading[1](false); }).catch(function () { loading[1](false); });
      } else if (tab[0] === "db") {
        loading[1](true);
        getDb(c.id, 3000, "dump").then(function (r) { data[1](r); loading[1](false); }).catch(function () { loading[1](false); });
      }
    }, [tab[0], c.id]);

    return h("div", { className: "lb-detail" },
      h("div", { className: "lb-tabs" },
        h(Button, { size: "sm", variant: tab[0] === "jobs" ? "default" : "ghost", onClick: function () { tab[1]("jobs"); } }, "Jobs"),
        h(Button, { size: "sm", variant: tab[0] === "logs" ? "default" : "ghost", onClick: function () { tab[1]("logs"); } }, "Logs"),
        h(Button, { size: "sm", variant: tab[0] === "db" ? "default" : "ghost", onClick: function () { tab[1]("db"); } }, "Database")
      ),
      loading[0] ? h("p", { className: "lb-muted" }, "Loading…") :
      tab[0] === "jobs" ? h(JobList, { data: data[0] }) :
      tab[0] === "logs" ? h(LogView, { data: data[0] }) :
      h(DbView, { data: data[0] })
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
          j.result ? h("pre", { className: "lb-pre" }, JSON.stringify(j.result, null, 2).slice(0, 2000)) : null
        );
      })
    );
  }

  function LogView(props) {
    var d = props.data;
    if (!d || !d.ok) return h("p", { className: "lb-err" }, (d && d.error) || "Failed to fetch logs");
    var logs = d.output || d.logs || d;
    if (typeof logs === "string") return h("pre", { className: "lb-pre lb-pre-scroll" }, logs);
    return h("pre", { className: "lb-pre lb-pre-scroll" }, JSON.stringify(logs, null, 2));
  }

  function DbView(props) {
    var d = props.data;
    if (!d || !d.ok) return h("p", { className: "lb-err" }, (d && d.error) || "Failed to fetch database");
    var tables = d.tables || d.output || d;
    if (typeof tables === "string") return h("pre", { className: "lb-pre" }, tables);
    return h("pre", { className: "lb-pre lb-pre-scroll" }, JSON.stringify(tables, null, 2));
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
