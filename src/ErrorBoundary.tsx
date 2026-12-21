import { Component, type ReactNode } from 'react'

// Shows the fallback instead of a blank page when something below throws.
export default class ErrorBoundary extends Component<{ fallback: ReactNode; children: ReactNode }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() {
    return { failed: true }
  }
  componentDidCatch(error: unknown) {
    console.error('Sundog:', error)
  }
  render() {
    return this.state.failed ? this.props.fallback : this.props.children
  }
}
