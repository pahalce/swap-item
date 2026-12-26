import type { Context } from "hono";

export const workerContext = (c: Context) => c.executionCtx as ExecutionContext;
