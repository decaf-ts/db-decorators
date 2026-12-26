import type { ModelBuilder } from "@decaf-ts/decorator-validation";

declare module "@decaf-ts/decorator-validation" {
  export interface ModelBuilder<M> {
    generated<N extends keyof M>(attr: N, type?: string): ModelBuilder<M>;
    hash<N extends keyof M>(attr: N): ModelBuilder<M>;
    composedFromKeys<N extends keyof M>(
      attr: N,
      args: string[],
      separator?: string,
      filterEmpty?: boolean | string[],
      hash?: boolean,
      prefix?: string,
      suffix?: string,
      groupsort?: { priority: number }
    ): ModelBuilder<M>;
    composed<N extends keyof M>(
      attr: N,
      args: string[],
      separator?: string,
      filterEmpty?: boolean | string[],
      hash?: boolean,
      prefix?: string,
      suffix?: string,
      groupsort?: { priority: number }
    ): ModelBuilder<M>;
    version<N extends keyof M>(attr: N): ModelBuilder<M>;
    transient<N extends keyof M>(attr: N): ModelBuilder<M>;
  }
}

export {};
