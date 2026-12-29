const { concurrently } = require("concurrently");
const services = {
  identity: "identity-service",
  organization: "organization-service",
  asset: "asset-service",
  inventory: "inventory-service",
  request: "service-request-service",
  maintenance: "maintenance-service",
  workorder: "workorder-service",
  notification: "notification-service",
  gateway: "api-gateway",
};
const { result } = concurrently(
  Object.entries(services).map(([name, app]) => ({
    name,
    command: "pnpm --filter " + app + " start:dev",
  })),
  { killOthersOn: ["success", "failure"] },
);
result.catch(() => {
  process.exitCode = 1;
});
