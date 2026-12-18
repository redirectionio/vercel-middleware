import { expect, test } from "@playwright/test";

const baseUrl = process.env.BASE_URL ?? "http://localhost:3002";

test.describe("Locale routing through the redirection.io middleware", () => {
    test("should redirect an unprefixed path to the detected locale", async ({ request }) => {
        const response = await request.get(`${baseUrl}/`, {
            headers: { "Accept-Language": "fr-FR,fr;q=0.9" },
            maxRedirects: 0,
        });

        expect(response.status()).toBe(307);
        expect(new URL(response.headers()["location"], baseUrl).pathname).toBe("/fr");
    });

    test("should render the localized page with the next-intl headers and cookie", async ({ page, context }) => {
        const response = await page.goto(`${baseUrl}/fr`);

        expect(response?.status()).toBe(200);
        expect(response?.headers()["link"]).toContain('hreflang="en"');
        expect(response?.headers()["x-next-intl-locale"]).toBe("fr");
        await expect(page.getByText("Bienvenue sur l'exemple d'application")).toBeVisible();

        const cookies = await context.cookies(baseUrl);
        expect(cookies.find((cookie) => cookie.name === "NEXT_LOCALE")?.value).toBe("fr");
    });

    test("should keep the locale chosen by the visitor", async ({ page, context }) => {
        await context.addCookies([{ name: "NEXT_LOCALE", value: "fr", url: baseUrl }]);

        await page.goto(`${baseUrl}/`);

        expect(new URL(page.url()).pathname).toBe("/fr");
    });
});

test.describe("redirection.io rules", () => {
    test("should redirect before next-intl adds a locale prefix", async ({ request }) => {
        const response = await request.get(`${baseUrl}/test-redirect`, { maxRedirects: 0 });

        expect(response.status()).toBe(301);
        expect(new URL(response.headers()["location"], baseUrl).pathname).toBe("/result-redirect");
    });

    test("should apply the rule instead of the next-intl redirection", async ({ request }) => {
        const response = await request.get(`${baseUrl}/test-new-body`, { maxRedirects: 0 });

        expect(response.status()).toBe(200);
        expect(await response.json()).toEqual({ hello: "world" });
    });
});
