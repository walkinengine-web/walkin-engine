"""One-shot: register the walkin_vps_key public key on the VPS via password SSH.

Usage:  python register_key.py
Prompts for the VPS root password (hidden), appends the public key, then
verifies a key-only login. Does NOT store the password anywhere.
"""
import getpass
import os
import sys
import paramiko

HOST = "89.251.29.95"
USER = "root"
PUBKEY_PATH = os.path.expanduser("~/.ssh/walkin_vps_key.pub")


def main() -> int:
    with open(PUBKEY_PATH) as f:
        pubkey = f.read().strip()

    password = getpass.getpass(f"Password for {USER}@{HOST}: ")

    client = paramiko.SSHClient()
    client.set_missing_host_key_policy(paramiko.AutoAddPolicy())
    try:
        client.connect(HOST, username=USER, password=password, timeout=30)
    except paramiko.AuthenticationException:
        print("Authentication failed — wrong password? Check the root password you set at reinstall.")
        return 1

    cmd = (
        "mkdir -p /root/.ssh && chmod 700 /root/.ssh && "
        f"grep -qF '{pubkey}' /root/.ssh/authorized_keys 2>/dev/null || "
        f"echo '{pubkey}' >> /root/.ssh/authorized_keys; chmod 600 /root/.ssh/authorized_keys; "
        "echo KEY_REGISTERED; whoami; grep PRETTY /etc/os-release"
    )
    _, out, err = client.exec_command(cmd)
    print(out.read().decode())
    e = err.read().decode()
    if e:
        print("STDERR:", e)
    client.close()

    # Now verify key-only auth.
    k = paramiko.SSHClient()
    k.set_missing_host_key_policy(paramiko.AutoAddPolicy())
    key = paramiko.Ed25519Key.from_private_key_file(os.path.expanduser("~/.ssh/walkin_vps_key"))
    try:
        k.connect(HOST, username=USER, pkey=key, timeout=30, allow_agent=False, look_for_keys=False)
    except paramiko.AuthenticationException:
        print("Key auth still failed after register — check /root/.ssh permissions on the VPS (console).")
        return 1
    _, out, _ = k.exec_command("echo KEY_AUTH_OK")
    print(out.read().decode().strip())
    k.close()
    print("Done. Claude Code can now drive the VPS with ssh -i ~/.ssh/walkin_vps_key.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
