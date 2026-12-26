import { redirect } from "@tanstack/react-router";
import { failureOf } from "../request-error.ts";

export async function orLogIn<T>(loading: Promise<T>, href: string) {
  try {
    return await loading;
  } catch (error) {
    throw failureOf(error) === "signed_out" ? redirect({ href, reloadDocument: true }) : error;
  }
}
