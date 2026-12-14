import { integration } from "@prismatic-io/spectral";
import flows from "./flows";
import { configPages } from "./configPages";

export { configPages } from "./configPages";

export default integration({
  name: "Acme OAuth Demo",
  description: "Calls the Acme mock provider to show Prismatic-managed OAuth token refresh",
  iconPath: "icon.png",
  flows,
  configPages,
});
