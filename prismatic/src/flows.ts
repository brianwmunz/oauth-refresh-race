import { flow } from "@prismatic-io/spectral";

// Notice what's NOT here: no lock, no refresh logic, no token storage.
// Prismatic refreshes the connection's token on its own, outside of your runs.
export const listWidgets = flow({
  name: "List Widgets",
  stableKey: "list-widgets",
  description: "Fetch widgets from Acme using the Acme connection",
  onExecution: async (context) => {
    const connection = context.configVars["Acme Connection"];
    const accessToken = connection.token?.access_token as string;
    const apiBase = new URL(connection.fields.tokenUrl as string).origin;

    const response = await fetch(`${apiBase}/api/widgets`, {
      headers: { authorization: `Bearer ${accessToken}` },
    });
    if (!response.ok) {
      throw new Error(`Acme returned ${response.status}`);
    }

    const data = (await response.json()) as { widgets: unknown[] };
    context.logger.info(`Fetched ${data.widgets.length} widgets from Acme`);
    return { data };
  },
});

export default [listWidgets];
