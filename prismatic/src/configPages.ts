import { configPage, connectionConfigVar, OAuth2Type } from "@prismatic-io/spectral";

// Point these at your Acme tunnel URL (see README). Prismatic's servers call the
// token URL and the API, so Acme has to be reachable from the internet.
const ACME_PUBLIC_URL = "https://YOUR-TUNNEL-URL";

export const configPages = {
  Connections: configPage({
    tagline: "Connect to Acme",
    elements: {
      "Acme Connection": connectionConfigVar({
        stableKey: "acme-connection",
        dataType: "connection",
        oauth2Type: OAuth2Type.AuthorizationCode,
        inputs: {
          authorizeUrl: {
            label: "Authorize URL",
            type: "string",
            required: true,
            default: `${ACME_PUBLIC_URL}/oauth/authorize`,
            permissionAndVisibilityType: "organization",
          },
          tokenUrl: {
            label: "Token URL",
            type: "string",
            required: true,
            default: `${ACME_PUBLIC_URL}/oauth/token`,
            permissionAndVisibilityType: "organization",
          },
          scopes: {
            label: "Scopes",
            type: "string",
            required: false,
            default: "widgets:read",
            permissionAndVisibilityType: "organization",
          },
          clientId: {
            label: "Client ID",
            type: "string",
            required: true,
            default: "acme-demo",
            permissionAndVisibilityType: "organization",
          },
          clientSecret: {
            label: "Client Secret",
            type: "password",
            required: true,
            default: "acme-secret",
            permissionAndVisibilityType: "organization",
          },
        },
      }),
    },
  }),
};
