import { SUPPORTED_LANGUAGES } from "./codeCompiler";

export function problemStarter(language: string, problem: string): string {
  if (problem.trim().toLowerCase() === "read and print a number") {
    const starters: Record<string, string> = {
      cpp: "#include <iostream>\nusing namespace std;\n\nint main() {\n    int n;\n    cin >> n;\n    // Print the required output here.\n    return 0;\n}\n",
      python: "import sys\n\ndef solve():\n    n = int(sys.stdin.readline())\n    # Print the required output here.\n\nif __name__ == '__main__':\n    solve()\n",
      java: "import java.util.Scanner;\n\npublic class Main {\n    public static void main(String[] args) {\n        Scanner in = new Scanner(System.in);\n        int n = in.nextInt();\n        // Print the required output here.\n    }\n}\n",
      javascript: "const fs = require('fs');\nconst n = Number(fs.readFileSync(0, 'utf8').trim());\n// Print the required output here.\n",
    };
    if (starters[language]) return starters[language];
  }
  const starter = SUPPORTED_LANGUAGES.find(l => l.id === language)?.starterCode || "";
  // Remove demonstration output from generic language templates.
  return starter.split("\n").filter(line => !line.includes("Hello from DSA404 CodeChef Compiler!")).join("\n");
}
