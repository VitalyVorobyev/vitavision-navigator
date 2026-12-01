import { createMiddleware } from "hono/factory";
import { createRemoteJWKSet, jwtVerify } from "jose";

import type { AppEnv } from "./env.ts";

const jwksByTeam = new Map<string, ReturnType<typeof createRemoteJWKSet>>();

function jwks(teamDomain: string) {
  let set = jwksByTeam.get(teamDomain);
  if (!set) {
    set = createRemoteJWKSet(new URL(`https://${teamDomain}/cdn-cgi/access/certs`));
    jwksByTeam.set(teamDomain, set);
  }
  return set;
}

/**
 * Verifies the Cloudflare Access JWT on every API request. Access already blocks unauthenticated
 * traffic at the edge; this check means a misconfigured route or a request that reaches the
 * workers.dev hostname directly still gets nothing.
 */
export const requireAccess = createMiddleware<AppEnv>(async (c, next) => {
  if (c.env.DEV_SKIP_ACCESS === "1") {
    c.set("identity", { subject: "dev@localhost", kind: "user" });
    return next();
  }
  const token = c.req.header("cf-access-jwt-assertion");
  if (!token || !c.env.ACCESS_TEAM_DOMAIN || !c.env.ACCESS_AUD) return c.json({ error: "unauthenticated" }, 401);
  try {
    const { payload } = await jwtVerify(token, jwks(c.env.ACCESS_TEAM_DOMAIN), {
      issuer: `https://${c.env.ACCESS_TEAM_DOMAIN}`,
      audience: c.env.ACCESS_AUD,
    });
    const email = typeof payload["email"] === "string" ? payload["email"] : undefined;
    const clientId = typeof payload["common_name"] === "string" ? payload["common_name"] : undefined;
    c.set("identity", email ? { subject: email, kind: "user" } : { subject: clientId ?? "service", kind: "service" });
  } catch {
    return c.json({ error: "invalid access token" }, 401);
  }
  return next();
});
