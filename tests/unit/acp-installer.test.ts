import { readFile } from "node:fs/promises";

describe("ACP fallback installer", () => {
  it("uses an immutable URL and verifies the downloaded installer", async () => {
    const source = await readFile("agent/scripts/acp.common.sh", "utf8");

    expect(source).toContain(
      "https://raw.githubusercontent.com/prmichaelsen/agent-context-protocol/${acp_install_commit}/agent/scripts/acp.install.sh",
    );
    expect(source).toContain(
      'acp_install_sha256="7fc7a2fca9092bf21921a0a90b35b6e66d422cc4596a0405f05c4b9cf0cdebbf"',
    );
    expect(source).toContain("calculate_checksum \"$acp_install_tmp\"");
    expect(source).not.toContain(
      "https://raw.githubusercontent.com/prmichaelsen/agent-context-protocol/mainline/agent/scripts/acp.install.sh | bash",
    );
  });
});
