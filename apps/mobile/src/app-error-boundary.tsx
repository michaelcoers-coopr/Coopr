import { Component, type ErrorInfo, type ReactNode } from 'react';
import { router } from 'expo-router';
import { CrashRecovery } from './crash-recovery';
import { reportCaughtError } from './error-reporter';

interface Props {
  children: ReactNode;
}

interface State {
  failed: boolean;
}

/** Catches render errors under the root layout. Saved rounds stay on disk. */
export class AppErrorBoundary extends Component<Props, State> {
  state: State = { failed: false };

  static getDerivedStateFromError(): State {
    return { failed: true };
  }

  componentDidCatch(error: Error, _info: ErrorInfo): void {
    void reportCaughtError(error, 'boundary').catch(() => {});
  }

  retry = (): void => {
    this.setState({ failed: false });
  };

  goHome = (): void => {
    this.setState({ failed: false });
    try {
      router.replace('/');
    } catch {
      // The recovery screen still offers Try again if navigation is unavailable.
    }
  };

  render(): ReactNode {
    if (this.state.failed) return <CrashRecovery retry={this.retry} goHome={this.goHome} />;
    return this.props.children;
  }
}
