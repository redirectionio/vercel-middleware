import { routing } from "@/i18n/routing";
import { createRedirectionIoMiddleware } from "@redirection.io/vercel-middleware/next";
import createMiddleware from "next-intl/middleware";

export default createRedirectionIoMiddleware({
    nextMiddleware: createMiddleware(routing),
});

export const config = {
    unstable_allowDynamic: ["/node_modules/@redirection.io/**"],
    matcher: ["/((?!api|_next/static|_next/image|.*\\.png$).*)?"],
};
