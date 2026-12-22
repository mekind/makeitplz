import { Component, type ErrorInfo, type ReactNode } from "react";

interface Props {
  children: ReactNode;
  resetKey: string;
}

interface State {
  error: Error | null;
}

export class FeatureErrorBoundary extends Component<Props, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidUpdate(prev: Props): void {
    if (prev.resetKey !== this.props.resetKey && this.state.error) this.setState({ error: null });
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error(error, info.componentStack);
  }

  render(): ReactNode {
    if (this.state.error) {
      return (
        <div className="feature-error" role="alert">
          <strong>이 기능만 잠시 멈췄어요.</strong>
          <p>다른 탭과 광장은 그대로예요. 주소 끝에 ?safe=1 을 붙이면 실험 효과를 끈 클린 모드로 열 수 있어요.</p>
        </div>
      );
    }
    return this.props.children;
  }
}
