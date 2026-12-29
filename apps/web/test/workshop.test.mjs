import assert from "node:assert/strict";
import test from "node:test";
import { hooks, nodes, webTab } from "./helpers/web-tab.mjs";

const icons = Object.fromEntries(
  [
    "ArrowRight",
    "ArrowUpRight",
    "CalendarDays",
    "ChevronRight",
    "ClipboardList",
    "LogOut",
    "Plus",
    "RefreshCw",
    "Search",
    "UserRound",
    "Wrench",
  ].map((name) => [name, name]),
);
test("Workshop shell preserves role navigation and highlights a child record's group", () => {
  const tab = webTab(async () => {
      throw new Error("Unexpected request");
    }),
    h = hooks();
  const roles = tab.load("features/workspace/role-workspace.ts");
  const profile = { fullName: "Nguyễn Minh", roles: ["SERVICE_MANAGER"] };
  const { default: Shell } = tab.load(
    "features/workspace/ServiceManagerShell.tsx",
    {
      "../platform/platform-shell.css": {},
      react: h.react,
      "react/jsx-runtime": h.jsx,
      "react-router-dom": {
        Link: "a",
        NavLink: "NavLink",
        useLocation: () => ({ pathname: "/app/maintenance/plan-1" }),
        useNavigate: () => () => {},
      },
      "lucide-react": icons,
      "../../auth/session": {
        useSession: () => ({ profile, clear() {} }),
        logout: async () => {},
      },
      "../notifications/NotificationInbox": {
        NotificationBell: "NotificationBell",
      },
      "./workspace-data": { useWorkspaceData: () => ({}) },
      "./role-workspace": roles,
      "./BranchManagement": { BranchScopeNotice: "BranchScopeNotice" },
    },
  );
  const tree = Shell({ children: "Actual route content" });
  const selected = nodes(
    tree,
    (n) => n.type === "a" && n.props["aria-current"] === "true",
  );
  assert.equal(selected[0].props.children, "Dịch vụ kỹ thuật");
  assert.ok(
    nodes(
      tree,
      (n) => n.type === "NavLink" && n.props.to === "/app/maintenance",
    ).length,
  );
  assert.equal(
    nodes(tree, (n) => n.props.to === "/app/inventory/transactions").length,
    0,
  );
  const main = nodes(tree, (n) => n.type === "main")[0];
  assert.ok(JSON.stringify(main).includes("Actual route content"));
});

test("Workshop shell keeps customer links in portal and applies role-specific header actions", () => {
  const tab = webTab(async () => {}),
    h = hooks();
  const roles = tab.load("features/workspace/role-workspace.ts");
  for (const role of Object.keys(roles.roleNames)) {
    const customer = role.startsWith("CUSTOMER"),
      platform = role === "PLATFORM_ADMIN";
    const { default: Shell } = tab.load(
      "features/workspace/ServiceManagerShell.tsx",
      {
        "../platform/platform-shell.css": {},
        react: h.react,
        "react/jsx-runtime": h.jsx,
        "react-router-dom": {
          Link: "a",
          NavLink: "NavLink",
          useLocation: () => ({ pathname: "/dashboard" }),
          useNavigate: () => () => {},
        },
        "lucide-react": icons,
        "../../auth/session": {
          useSession: () => ({
            profile: {
              fullName: "Nguyễn Minh",
              roles: [role],
              customerId: customer ? "customer-1" : null,
              userType: customer
                ? "CUSTOMER"
                : platform
                  ? "PLATFORM_STAFF"
                  : "TENANT_STAFF",
            },
          }),
          logout: async () => {},
        },
        "../notifications/NotificationInbox": {
          NotificationBell: "NotificationBell",
        },
        "./workspace-data": {
          useWorkspaceData: (area, path) => {
            if (!path) return {};
            assert.ok(!platform);
            if (area === "inventory") {
              assert.equal(role, "INVENTORY_STAFF");
              return { data: { items: [{ name: "Kho Đà Nẵng" }] } };
            }
            assert.equal(
              path,
              customer
                ? role === "CUSTOMER_ADMIN"
                  ? "/customers/customer-1"
                  : "/site-members/company"
                : "/staff/me/company",
            );
            return { data: { name: "Công ty An Phúc" } };
          },
        },
        "./role-workspace": roles,
        "./BranchManagement": { BranchScopeNotice: "BranchScopeNotice" },
      },
    );
    const tree = Shell({ children: "Route" });
    const header = JSON.stringify(nodes(tree, (n) => n.type === "header")[0]);
    assert.equal(header.includes("Công ty An Phúc"), !platform);
    assert.equal(header.includes("Kho Đà Nẵng"), role === "INVENTORY_STAFF");
    const links = nodes(tree, (n) => n.type === "a" || n.type === "NavLink")
      .map((n) => n.props.to)
      .filter(Boolean);
    if (role === "CUSTOMER_ADMIN") {
      const serviceLink = nodes(
        tree,
        (n) => n.type === "a" && n.props.to === "/portal/issues",
      )[0];
      assert.ok(serviceLink);
      assert.equal(serviceLink.props.state?.issueBackground, undefined);
    }
    const prefix = customer ? "/portal/" : platform ? "/admin/" : "/app/";
    assert.ok(
      links.every(
        (path) =>
          path === "/dashboard" ||
          (role === "CUSTOMER_ADMIN" && path === "/portal") ||
          path.startsWith(prefix),
      ),
      role,
    );
    const bells = nodes(tree, (n) => n.type === "NotificationBell");
    assert.equal(bells.length, 1);
    const lookup = nodes(
      tree,
      (n) => n.type === "a" && n.props.className === "workshop-lookup",
    );
    assert.equal(lookup.length, 0);
    assert.equal(
      nodes(tree, (n) => n.props.className === "workshop-local-nav").length,
      0,
    );
    if (platform) assert.equal(bells[0].props.href, "/admin/notifications");
    if (customer) assert.equal(bells[0].props.href, "/portal/notifications");
    assert.equal(links.includes("/admin/audit-logs"), false);
  }
});
