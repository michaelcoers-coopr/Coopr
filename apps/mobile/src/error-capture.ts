import { flushErrorQueue, reportCaughtError } from './error-reporter';

type GlobalHandler = (error: unknown, isFatal?: boolean) => void;

interface ErrorUtilsLike {
  getGlobalHandler?: () => GlobalHandler;
  setGlobalHandler?: (handler: GlobalHandler) => void;
}

let installed = false;
let previous: GlobalHandler | null = null;

function errorUtils(): ErrorUtilsLike | null {
  const value = (globalThis as { ErrorUtils?: ErrorUtilsLike }).ErrorUtils;
  return value ?? null;
}

function reportUnknown(error: unknown, kind: 'js' | 'rejection'): void {
  void reportCaughtError(error, kind).catch(() => {});
}

/** Catch JS errors and promise rejections. Native process crashes stay out of scope. */
export function installErrorCapture(): void {
  if (installed) return;
  installed = true;
  const utils = errorUtils();
  if (utils?.getGlobalHandler && utils.setGlobalHandler) {
    previous = utils.getGlobalHandler();
    utils.setGlobalHandler((error, isFatal) => {
      reportUnknown(error, 'js');
      previous?.(error, isFatal);
    });
  }
  const target = globalThis as typeof globalThis & {
    addEventListener?: (type: string, listener: (event: { reason?: unknown }) => void) => void;
    onunhandledrejection?: ((event: { reason?: unknown }) => void) | null;
  };
  if (typeof target.addEventListener === 'function') {
    target.addEventListener('unhandledrejection', (event) => {
      reportUnknown(event.reason ?? event, 'rejection');
    });
  } else {
    const prior = target.onunhandledrejection;
    target.onunhandledrejection = (event) => {
      reportUnknown(event?.reason ?? event, 'rejection');
      prior?.(event);
    };
  }
  void flushErrorQueue().catch(() => {});
}

export function resetErrorCaptureForTests(): void {
  installed = false;
  previous = null;
}
