export type ConfigurationStatus = "configured" | "not_configured";
export type ConfigurationReadiness = { configured: boolean; status: ConfigurationStatus };

export type SetupStatus = {
  project: ConfigurationReadiness;
  dashboardAuth: ConfigurationReadiness;
  supabaseServer: ConfigurationReadiness;
  slack: ConfigurationReadiness;
  githubReceiver: {
    enabled: boolean;
    configured: boolean;
    status: ConfigurationStatus | "disabled";
  };
};

const present = (value: string | undefined) => Boolean(value?.trim());
const readiness = (configured: boolean): ConfigurationReadiness => ({
  configured,
  status: configured ? "configured" : "not_configured",
});

/** Local configuration only: never probes services or claims a working connection. */
export function getSetupStatus(): SetupStatus {
  const env = process.env;
  const githubEnabled = env.GITHUB_PR_PILOT_ENABLED === "true";
  const repoId = env.GITHUB_PR_REPOSITORY_ID ?? "";
  const githubConfigured =
    present(env.GITHUB_PR_WEBHOOK_SECRET) &&
    /^[1-9][0-9]*$/.test(repoId) &&
    Number.isSafeInteger(Number(repoId)) &&
    /^[CG][A-Z0-9]{1,31}$/.test(env.GITHUB_PR_SLACK_CHANNEL_ID ?? "") &&
    present(env.SLACK_BOT_TOKEN);

  return {
    // The default project fallback alone does not establish explicit project setup.
    project: readiness(present(env.AGENTGATE_PROJECT) && present(env.AGENTGATE_PROJECT_KEY)),
    dashboardAuth: readiness(
      present(env.DASHBOARD_PASSWORD) && present(env.DASHBOARD_SESSION_SECRET),
    ),
    supabaseServer: readiness(present(env.SUPABASE_URL) && present(env.SUPABASE_SERVICE_ROLE_KEY)),
    slack: readiness(
      present(env.SLACK_BOT_TOKEN) &&
        present(env.SLACK_SIGNING_SECRET) &&
        present(env.SLACK_CHANNEL_ID),
    ),
    githubReceiver: {
      enabled: githubEnabled,
      configured: githubConfigured,
      status: githubEnabled ? (githubConfigured ? "configured" : "not_configured") : "disabled",
    },
  };
}
