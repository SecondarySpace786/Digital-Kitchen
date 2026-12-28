import assert from "node:assert/strict";
import { createServer, type AddressInfo } from "node:net";
import { afterEach, mock, test } from "node:test";
import { isEmailConfigured, sendEmail } from "@/lib/email";

const message = {
  restaurantId: null,
  to: "guest@outlook.com",
  subject: "Payment Successful",
  html: "<p>Receipt</p>",
  text: "Receipt",
  logTag: "TEST",
};

const originalEnv = { ...process.env };

afterEach(() => {
  process.env = { ...originalEnv };
  mock.restoreAll();
});

/** Just enough SMTP to drive Nodemailer without reaching the internet. */
async function startSmtpServer(replies: { auth?: string; rcpt?: string } = {}) {
  const received = { commands: [] as string[], data: "" };
  const server = createServer((socket) => {
    let inData = false;
    let buffer = "";
    socket.write("220 test ESMTP\r\n");
    socket.on("data", (chunk) => {
      buffer += chunk.toString();
      const lines = buffer.split("\r\n");
      buffer = lines.pop() ?? "";
      for (const line of lines) {
        if (inData) {
          if (line === ".") {
            inData = false;
            socket.write("250 2.0.0 OK queued\r\n");
          } else received.data += `${line}\n`;
          continue;
        }
        received.commands.push(line);
        const verb = line.split(" ")[0].toUpperCase();
        if (verb === "EHLO") socket.write("250-test\r\n250 AUTH PLAIN\r\n");
        else if (verb === "AUTH") socket.write(`${replies.auth ?? "235 2.7.0 Accepted"}\r\n`);
        else if (verb === "RCPT") socket.write(`${replies.rcpt ?? "250 2.1.5 OK"}\r\n`);
        else if (verb === "DATA") {
          inData = true;
          socket.write("354 Go ahead\r\n");
        } else if (verb === "QUIT") socket.end("221 Bye\r\n");
        else socket.write("250 OK\r\n");
      }
    });
    socket.on("error", () => {});
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  return {
    received,
    port: (server.address() as AddressInfo).port,
    close: () => server.close(),
  };
}

function useSmtp(port: number) {
  Object.assign(process.env, {
    EMAIL_PROVIDER: "smtp",
    SMTP_HOST: "127.0.0.1",
    SMTP_PORT: String(port),
    SMTP_SECURE: "false",
    SMTP_USER: "restaurant@gmail.com",
    SMTP_PASS: "app-password",
    SMTP_FROM_NAME: "Digital Restaurant",
    RESEND_API_KEY: "re_unused",
    EMAIL_FROM: "TableOS <onboarding@resend.dev>",
  });
}

test("SMTP sends from the signed-in Gmail account to the customer", async () => {
  const smtp = await startSmtpServer();
  useSmtp(smtp.port);

  const result = await sendEmail(message);
  smtp.close();

  assert.equal(result.sent, true);
  assert.ok(result.messageId);
  assert.ok(smtp.received.commands.includes("MAIL FROM:<restaurant@gmail.com>"));
  assert.ok(smtp.received.commands.includes("RCPT TO:<guest@outlook.com>"));
  assert.match(smtp.received.data, /^From: Digital Restaurant <restaurant@gmail\.com>$/m);
  assert.doesNotMatch(smtp.received.data, /resend\.dev/);
});

test("SMTP shows the restaurant name as sender when one is given", async () => {
  const smtp = await startSmtpServer();
  useSmtp(smtp.port);

  await sendEmail({ ...message, fromName: "Cafe One" });
  smtp.close();

  assert.match(smtp.received.data, /^From: Cafe One <restaurant@gmail\.com>$/m);
});

test("SMTP never expands one recipient field into several", async () => {
  const smtp = await startSmtpServer();
  useSmtp(smtp.port);

  await sendEmail({ ...message, to: "guest@outlook.com, other@example.com" });
  smtp.close();

  const recipients = smtp.received.commands.filter((line) => line.startsWith("RCPT"));
  assert.ok(recipients.length <= 1, recipients.join(" | "));
});

const failures = [
  ["a wrong password", { auth: "535 5.7.8 Bad credentials" }, "AUTH_FAILED"],
  ["a rejected address", { rcpt: "550 5.1.1 No such user" }, "INVALID_RECIPIENT"],
  ["the daily limit", { rcpt: "550 5.4.5 Daily user sending limit exceeded" }, "RATE_LIMITED"],
] as const;

for (const [name, replies, reason] of failures) {
  test(`SMTP reports ${name} without claiming success`, async () => {
    const smtp = await startSmtpServer(replies);
    useSmtp(smtp.port);
    const warn = mock.method(console, "warn", () => {});

    const result = await sendEmail(message);
    smtp.close();

    assert.deepEqual(result, { sent: false, reason });
    assert.doesNotMatch(String(warn.mock.calls[0].arguments), /app-password|guest@/);
  });
}

test("SMTP reports an unreachable server as a network error", async () => {
  const smtp = await startSmtpServer();
  smtp.close();
  useSmtp(smtp.port);
  mock.method(console, "warn", () => {});

  assert.deepEqual(await sendEmail(message), { sent: false, reason: "NETWORK_ERROR" });
});

test("SMTP without a password is reported as not configured", async () => {
  useSmtp(1);
  delete process.env.SMTP_PASS;

  assert.equal(isEmailConfigured(), false);
  assert.deepEqual(await sendEmail(message), {
    sent: false,
    reason: "EMAIL_NOT_CONFIGURED",
  });
});

test("Resend stays in use when EMAIL_PROVIDER is not smtp", async () => {
  delete process.env.EMAIL_PROVIDER;
  process.env.RESEND_API_KEY = "re_test";
  const fetchMock = mock.method(globalThis, "fetch", async () =>
    Response.json({ id: "resend-1" })
  );

  assert.deepEqual(await sendEmail(message), { sent: true, messageId: "resend-1" });
  assert.equal(fetchMock.mock.calls[0].arguments[0], "https://api.resend.com/emails");
});

test("an unknown EMAIL_PROVIDER sends nothing", async () => {
  process.env.EMAIL_PROVIDER = "smpt";
  process.env.RESEND_API_KEY = "re_test";
  const fetchMock = mock.method(globalThis, "fetch", async () => Response.json({}));

  assert.deepEqual(await sendEmail(message), {
    sent: false,
    reason: "EMAIL_NOT_CONFIGURED",
  });
  assert.equal(fetchMock.mock.callCount(), 0);
});
