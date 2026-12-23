import type { IncomingMessage, ServerResponse } from "node:http";
import type { Plugin } from "vite";

const PREFIX = "/dicom-web";

// Exactly what the viewer reads: QIDO-RS searches and WADO-RS retrieval. An
// allowlist on the raw path, so that neither `..` nor an encoded form of it
// can climb out of /dicom-web into Orthanc's REST API, which can delete
// studies. Keep in step with docker/nginx/app.conf.template.
const ALLOWED_PATH =
  /^\/dicom-web\/(studies|series|instances)(\/[A-Za-z0-9_-][A-Za-z0-9._,-]*)*\/?$/;

type Next = (error?: unknown) => void;

/** True if the request may be sent on to the PACS, given a valid session. */
export const isAllowedDicomWebRequest = (method: string | undefined, url: string): boolean =>
  (method === "GET" || method === "HEAD") && ALLOWED_PATH.test(url.split("?", 1)[0]);

/**
 * Connect middleware in front of the `/dicom-web` proxy.
 *
 * The proxy adds Orthanc's credentials to whatever it forwards, so everything
 * that reaches it is fully trusted by the PACS. This decides what may reach it:
 * read-only DICOMweb requests from a caller the backend knows. Any doubt,
 * including an unreachable backend, is a refusal.
 */
export const createDicomWebGuard = (backendUrl: string, fetchImpl: typeof fetch = fetch) => {
  const sessionUrl = new URL("/api/v1/auth/session", backendUrl);

  return async (req: IncomingMessage, res: ServerResponse, next: Next): Promise<void> => {
    const url = req.url ?? "";
    // Same prefix test the proxy itself uses, so nothing slips in between.
    if (!url.startsWith(PREFIX)) {
      next();
      return;
    }

    const refuse = (status: number) => {
      res.statusCode = status;
      res.end();
    };

    if (!isAllowedDicomWebRequest(req.method, url)) {
      refuse(403);
      return;
    }

    let status: number;
    try {
      const { cookie, authorization } = req.headers;
      const response = await fetchImpl(sessionUrl, {
        headers: { ...(cookie && { cookie }), ...(authorization && { authorization }) },
        redirect: "manual",
      });
      status = response.status;
    } catch {
      refuse(502);
      return;
    }

    if (status === 204) {
      next();
    } else {
      refuse(status === 401 || status === 403 ? status : 502);
    }
  };
};

export const dicomWebGuard = (backendUrl: string): Plugin => ({
  name: "radiolyze:dicom-web-guard",
  configureServer: (server) => {
    server.middlewares.use(createDicomWebGuard(backendUrl));
  },
  // `vite preview` inherits server.proxy, credentials included.
  configurePreviewServer: (server) => {
    server.middlewares.use(createDicomWebGuard(backendUrl));
  },
});
