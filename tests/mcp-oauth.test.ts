import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  createOAuthConsentToken,
  getAllowedScopesForSubject,
  getMcpEndpointFromResource,
  getOAuthMetadata,
  getProtectedResourceMetadata,
  getWwwAuthenticateHeader,
  filterValidRedirectUris,
  issueMcpAccessToken,
  isMcpResourceAllowedForSubject,
  isSameOAuthResource,
  isValidMcpResource,
  isValidRedirectUri,
  normalizeOAuthResource,
  normalizeScopes,
  sha256Base64Url,
  verifyMcpAccessToken,
  verifyOAuthConsentToken,
  verifyPkceS256,
} from "../src/lib/mcp-oauth";

describe("MCP OAuth helpers", () => {
  it("builds authorization server and protected resource metadata", () => {
    const previousIssuer = process.env.OAUTH_ISSUER;
    process.env.OAUTH_ISSUER = "https://flowlink.flowtech.co.jp/";

    try {
      const authMetadata = getOAuthMetadata();
      assert.equal(authMetadata.issuer, "https://flowlink.flowtech.co.jp");
      assert.equal(authMetadata.authorization_endpoint, "https://flowlink.flowtech.co.jp/oauth/authorize");
      assert.equal(authMetadata.revocation_endpoint, "https://flowlink.flowtech.co.jp/oauth/revoke");
      assert.deepEqual(authMetadata.protected_resources, [
        "https://flowlink.flowtech.co.jp/api/mcp/company",
        "https://flowlink.flowtech.co.jp/api/mcp/engineer",
      ]);
      assert.deepEqual(authMetadata.scopes_supported, [
        "company_profile:read",
        "company_profile:write",
        "engineer_profile:read",
        "engineer_profile:write",
        "engineer_search:read",
        "public_project:read",
        "company_project:read",
        "company_project:write",
        "company_project:publish",
      ]);
      assert.deepEqual(authMetadata.code_challenge_methods_supported, ["S256"]);

      const resourceMetadata = getProtectedResourceMetadata();
      assert.equal(resourceMetadata.resource, "https://flowlink.flowtech.co.jp/api/mcp/company");
      assert.deepEqual(resourceMetadata.authorization_servers, ["https://flowlink.flowtech.co.jp"]);
      assert.deepEqual(resourceMetadata.scopes_supported, [
        "company_profile:read",
        "company_profile:write",
        "public_project:read",
        "company_project:read",
        "company_project:write",
        "company_project:publish",
        "engineer_search:read",
      ]);

      const engineerResourceMetadata = getProtectedResourceMetadata(
        "https://flowlink.flowtech.co.jp/.well-known/oauth-protected-resource/api/mcp/engineer",
      );
      assert.equal(engineerResourceMetadata.resource, "https://flowlink.flowtech.co.jp/api/mcp/engineer");
      assert.deepEqual(engineerResourceMetadata.scopes_supported, [
        "public_project:read",
        "engineer_profile:read",
        "engineer_profile:write",
      ]);
    } finally {
      if (previousIssuer === undefined) delete process.env.OAUTH_ISSUER;
      else process.env.OAUTH_ISSUER = previousIssuer;
    }
  });

  it("uses the request origin when OAUTH_ISSUER is not configured", () => {
    const previousIssuer = process.env.OAUTH_ISSUER;
    const previousAppUrl = process.env.NEXT_PUBLIC_APP_URL;
    delete process.env.OAUTH_ISSUER;
    delete process.env.NEXT_PUBLIC_APP_URL;

    try {
      const request = new Request(
        "https://flow-link-v2-git-develop-example.vercel.app/.well-known/oauth-protected-resource/api/mcp/company",
      );
      const authMetadata = getOAuthMetadata(request);
      assert.equal(authMetadata.issuer, "https://flow-link-v2-git-develop-example.vercel.app");
      assert.equal(
        authMetadata.authorization_endpoint,
        "https://flow-link-v2-git-develop-example.vercel.app/oauth/authorize",
      );

      const resourceMetadata = getProtectedResourceMetadata(request);
      assert.equal(resourceMetadata.resource, "https://flow-link-v2-git-develop-example.vercel.app/api/mcp/company");
      assert.deepEqual(resourceMetadata.authorization_servers, ["https://flow-link-v2-git-develop-example.vercel.app"]);
      assert.deepEqual(resourceMetadata.scopes_supported, [
        "company_profile:read",
        "company_profile:write",
        "public_project:read",
        "company_project:read",
        "company_project:write",
        "company_project:publish",
        "engineer_search:read",
      ]);
    } finally {
      if (previousIssuer === undefined) delete process.env.OAUTH_ISSUER;
      else process.env.OAUTH_ISSUER = previousIssuer;
      if (previousAppUrl === undefined) delete process.env.NEXT_PUBLIC_APP_URL;
      else process.env.NEXT_PUBLIC_APP_URL = previousAppUrl;
    }
  });

  it("falls back to the configured app URL for untrusted request origins", () => {
    const previousIssuer = process.env.OAUTH_ISSUER;
    const previousAppUrl = process.env.NEXT_PUBLIC_APP_URL;
    delete process.env.OAUTH_ISSUER;
    process.env.NEXT_PUBLIC_APP_URL = "https://flowlink.flowtech.co.jp";

    try {
      const request = new Request("https://attacker.example.test/.well-known/oauth-protected-resource");
      const authMetadata = getOAuthMetadata(request);
      assert.equal(authMetadata.issuer, "https://flowlink.flowtech.co.jp");

      const resourceMetadata = getProtectedResourceMetadata(request);
      assert.equal(resourceMetadata.resource, "https://flowlink.flowtech.co.jp/api/mcp/company");
    } finally {
      if (previousIssuer === undefined) delete process.env.OAUTH_ISSUER;
      else process.env.OAUTH_ISSUER = previousIssuer;
      if (previousAppUrl === undefined) delete process.env.NEXT_PUBLIC_APP_URL;
      else process.env.NEXT_PUBLIC_APP_URL = previousAppUrl;
    }
  });

  it("normalizes only supported scopes", () => {
    assert.deepEqual(normalizeScopes("public_project:read company_project:write public_project:read"), [
      "public_project:read",
      "company_project:write",
    ]);
    assert.deepEqual(normalizeScopes(undefined), ["public_project:read"]);
    assert.deepEqual(normalizeScopes("company_profile:read company_profile:write"), [
      "company_profile:read",
      "company_profile:write",
    ]);
    assert.deepEqual(normalizeScopes("engineer_profile:read engineer_profile:write"), [
      "engineer_profile:read",
      "engineer_profile:write",
    ]);
    assert.deepEqual(normalizeScopes("engineer_search:read"), ["engineer_search:read"]);
    assert.equal(normalizeScopes("project:read"), null);
    assert.equal(normalizeScopes("project:write"), null);
    assert.equal(normalizeScopes("project:publish"), null);
    assert.equal(normalizeScopes("project:edit"), null);
    assert.equal(normalizeScopes("profile:read"), null);
  });

  it("allows engineer search scope only for company accounts", () => {
    assert.equal(getAllowedScopesForSubject("company").includes("engineer_search:read"), true);
    assert.equal(getAllowedScopesForSubject("engineer").includes("engineer_search:read"), false);
    assert.equal(getAllowedScopesForSubject("unregistered").includes("engineer_search:read"), false);
  });

  it("allows MCP resources only for matching account personas", () => {
    const companyResource = "https://flowlink.flowtech.co.jp/api/mcp/company";
    const engineerResource = "https://flowlink.flowtech.co.jp/api/mcp/engineer";

    assert.equal(getMcpEndpointFromResource(companyResource), "company");
    assert.equal(getMcpEndpointFromResource(engineerResource), "engineer");
    assert.equal(isMcpResourceAllowedForSubject(companyResource, "company"), true);
    assert.equal(isMcpResourceAllowedForSubject(companyResource, "engineer"), false);
    assert.equal(isMcpResourceAllowedForSubject(engineerResource, "engineer"), true);
    assert.equal(isMcpResourceAllowedForSubject(engineerResource, "company"), false);
    assert.equal(isMcpResourceAllowedForSubject(engineerResource, "unregistered"), false);
  });

  it("validates MCP resource indicators for audience binding", () => {
    assert.equal(
      normalizeOAuthResource("HTTPS://FLOW-LINK-V2-GIT-DEVELOP-EXAMPLE.VERCEL.APP/api/mcp"),
      "https://flow-link-v2-git-develop-example.vercel.app/api/mcp",
    );
    assert.equal(isValidMcpResource("https://flow-link-v2-git-develop-example.vercel.app/api/mcp"), false);
    assert.equal(isValidMcpResource("https://flow-link-v2-git-develop-example.vercel.app/api/mcp/company"), true);
    assert.equal(isValidMcpResource("https://flow-link-v2-git-develop-example.vercel.app/api/mcp/company#token"), false);
    assert.equal(isValidMcpResource("https://flow-link-v2-git-develop-example.vercel.app/api/other"), false);
    assert.equal(
      isSameOAuthResource(
        "HTTPS://FLOW-LINK-V2-GIT-DEVELOP-EXAMPLE.VERCEL.APP/api/mcp/company",
        "https://flow-link-v2-git-develop-example.vercel.app/api/mcp/company",
      ),
      true,
    );
  });

  it("builds WWW-Authenticate challenges with MCP resource metadata and scope", () => {
    const request = new Request("https://flow-link-v2-git-develop-example.vercel.app/api/mcp/company");
    assert.equal(
      getWwwAuthenticateHeader(request, {
        error: "insufficient_scope",
        scope: "company_project:write",
        errorDescription: "Missing required scope: company_project:write",
      }),
      'Bearer error="insufficient_scope", scope="company_project:write", resource_metadata="https://flow-link-v2-git-develop-example.vercel.app/.well-known/oauth-protected-resource/api/mcp/company", error_description="Missing required scope: company_project:write"',
    );
  });

  it("validates OAuth redirect URI shape", () => {
    assert.equal(isValidRedirectUri("https://example.com/callback"), true);
    assert.equal(isValidRedirectUri("http://localhost:8787/callback"), true);
    assert.equal(isValidRedirectUri("http://127.0.0.1:8787/callback"), true);
    assert.equal(isValidRedirectUri("http://example.com/callback"), false);
    assert.equal(isValidRedirectUri("cursor://anysphere.cursor-mcp/oauth/callback"), true);
    assert.equal(isValidRedirectUri("cursor://example.com/oauth/callback"), true);
    assert.equal(isValidRedirectUri("com.example.app:/oauth/callback"), true);
    assert.equal(isValidRedirectUri("data:text/plain,callback"), false);
    assert.equal(isValidRedirectUri("blob:https://example.com/callback"), false);
    assert.equal(isValidRedirectUri("javascript:alert(1)"), false);
    assert.equal(isValidRedirectUri("file:///tmp/callback"), false);
    assert.equal(isValidRedirectUri("https://example.com/callback#fragment"), false);
  });

  it("filters redirect URIs to supported web and private-use schemes for dynamic registration input", () => {
    assert.deepEqual(
      filterValidRedirectUris([
        "cursor://anysphere.cursor-mcp/oauth/callback",
        "com.example.app:/oauth/callback",
        "javascript:alert(1)",
        "https://www.cursor.com/agents/mcp/oauth/callback",
        "http://localhost:8787/callback",
      ]),
      [
        "cursor://anysphere.cursor-mcp/oauth/callback",
        "com.example.app:/oauth/callback",
        "https://www.cursor.com/agents/mcp/oauth/callback",
        "http://localhost:8787/callback",
      ],
    );
  });

  it("verifies S256 PKCE challenges", () => {
    const verifier = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789-._~";
    const challenge = sha256Base64Url(verifier);

    assert.equal(verifyPkceS256(verifier, challenge), true);
    assert.equal(verifyPkceS256(`${verifier}x`, challenge), false);
  });

  it("issues and verifies JWT MCP access tokens", () => {
    const previousSecret = process.env.AUTH_SECRET;
    const previousIssuer = process.env.OAUTH_ISSUER;
    process.env.AUTH_SECRET = "test-secret";
    process.env.OAUTH_ISSUER = "https://flowlink.flowtech.co.jp";

    try {
      const token = issueMcpAccessToken({
        clientId: "client-1",
        userId: "user-1",
        companyId: "company-1",
        resource: "https://flowlink.flowtech.co.jp/api/mcp/company",
        scope: "public_project:read company_project:write",
      });

      const auth = verifyMcpAccessToken(token, new Request("https://flowlink.flowtech.co.jp/api/mcp/company"));
      assert.deepEqual(auth, {
        clientId: "client-1",
        userId: "user-1",
        companyId: "company-1",
        resource: "https://flowlink.flowtech.co.jp/api/mcp/company",
        scopes: ["public_project:read", "company_project:write"],
      });
      assert.equal(verifyMcpAccessToken(token, new Request("https://flowlink.flowtech.co.jp/api/mcp/engineer")), null);
      assert.equal(verifyMcpAccessToken(`${token}x`, new Request("https://flowlink.flowtech.co.jp/api/mcp/company")), null);
      process.env.AUTH_SECRET = "different-secret";
      assert.equal(verifyMcpAccessToken(token, new Request("https://flowlink.flowtech.co.jp/api/mcp/company")), null);
    } finally {
      if (previousSecret === undefined) delete process.env.AUTH_SECRET;
      else process.env.AUTH_SECRET = previousSecret;
      if (previousIssuer === undefined) delete process.env.OAUTH_ISSUER;
      else process.env.OAUTH_ISSUER = previousIssuer;
    }
  });

  it("signs OAuth consent tokens for authorize confirmation", () => {
    const previousSecret = process.env.AUTH_SECRET;
    process.env.AUTH_SECRET = "test-secret";

    try {
      const token = createOAuthConsentToken({
        userId: "user-1",
        clientId: "client-1",
        redirectUri: "https://example.com/callback",
        resource: "https://flowlink.flowtech.co.jp/api/mcp/engineer",
        scope: "public_project:read",
        codeChallenge: "challenge",
        codeChallengeMethod: "S256",
      });

      const consent = verifyOAuthConsentToken(token);
      assert.equal(consent?.userId, "user-1");
      assert.equal(consent?.clientId, "client-1");
      assert.equal(consent?.scope, "public_project:read");
      assert.equal(verifyOAuthConsentToken(`${token}x`), null);
    } finally {
      if (previousSecret === undefined) delete process.env.AUTH_SECRET;
      else process.env.AUTH_SECRET = previousSecret;
    }
  });
});
