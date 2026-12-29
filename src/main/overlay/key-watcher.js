import { spawn as nodeSpawn } from 'node:child_process'

/**
 * Tells when a key (or a combination) is held down, anywhere, without taking the key from the game:
 * a small hidden PowerShell process asks Windows for the state of just those keys about 80 times a
 * second and prints a line when it changes. Only the state of the chosen keys is looked at; no
 * other key is read, and nothing is recorded. Windows only.
 *
 * @param {{ spawn?: typeof nodeSpawn, platform?: string }} [deps]
 */
export function createKeyWatcher({ spawn = nodeSpawn, platform = process.platform } = {}) {
  return {
    /**
     * @param {number[]} codes  Windows virtual-key codes (whole numbers; they go into the script).
     * @param {(held: boolean) => void} onChange  Called with the first state and each change.
     * @returns {() => void} stop
     */
    start(codes, onChange) {
      if (platform !== 'win32' || codes.length === 0 || !codes.every(Number.isInteger)) {
        return () => {}
      }
      const script = [
        'Add-Type -Namespace W -Name K -MemberDefinition \'[DllImport("user32.dll")] public static extern short GetAsyncKeyState(int vKey);\'',
        // Below normal priority, so it never competes with the game for a core.
        '(Get-Process -Id $PID).PriorityClass = "BelowNormal"',
        `$codes = @(${codes.join(',')})`,
        '$last = $null',
        'while ($true) {',
        '  $down = $true',
        '  foreach ($c in $codes) { if (([W.K]::GetAsyncKeyState($c) -band 0x8000) -eq 0) { $down = $false } }',
        '  if ($down -ne $last) { $last = $down; [Console]::Out.WriteLine($(if ($down) { "1" } else { "0" })); [Console]::Out.Flush() }',
        '  Start-Sleep -Milliseconds 12',
        '}',
      ].join('\n')
      const child = spawn(
        'powershell.exe',
        ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', script],
        { windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] },
      )
      let buffer = ''
      child.stdout?.on('data', (chunk) => {
        buffer += chunk
        const lines = buffer.split(/\r?\n/)
        buffer = lines.pop() ?? ''
        for (const line of lines) {
          if (line === '1' || line === '0') onChange(line === '1')
        }
      })
      child.on('error', () => {})
      return () => {
        child.kill()
      }
    },
  }
}

/** @typedef {ReturnType<typeof createKeyWatcher>} KeyWatcher */
