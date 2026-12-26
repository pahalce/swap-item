import startHandler from "@tanstack/react-start/server-entry";
import { createApp } from "./app.ts";

export default createApp((request, context) => startHandler.fetch(request, { context }));
