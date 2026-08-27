/**
 * Custom Jest environment that extends jsdom but preserves Node.js globals
 * (Response, Request, Headers, FormData, Blob, TextEncoder, TextDecoder)
 * that jsdom doesn't provide but are needed for Fetch API tests.
 */
import JestEnvironmentJsdom from 'jest-environment-jsdom';

class CustomJsdomEnvironment extends JestEnvironmentJsdom {
  async setup(): Promise<void> {
    await super.setup();
    // Copy Node.js globals that jsdom doesn't provide
    const nodeGlobals = {
      Response: global.Response,
      Request: global.Request,
      Headers: global.Headers,
      FormData: global.FormData,
      Blob: global.Blob,
      TextEncoder: global.TextEncoder,
      TextDecoder: global.TextDecoder,
      DOMException: global.DOMException,
    };
    for (const [key, value] of Object.entries(nodeGlobals)) {
      if (typeof value !== 'undefined' && typeof (this.global as Record<string, unknown>)[key] === 'undefined') {
        (this.global as Record<string, unknown>)[key] = value;
      }
    }
  }
}

export default CustomJsdomEnvironment;
