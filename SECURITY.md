# Security

Linestop keeps what your agent received and wrote in `.linestop/texts.jsonl`, readable only by your user account and not encrypted. Common personal data is removed first, but not all of it can be recognised. The review page listens on 127.0.0.1 only and needs the key in its address.

Found a way to read the texts without the key, to change the record without `linestop verify` seeing it, or to open a stopped line without a restart in the record? Please report it privately to info@mustashar.org, or with **Report a vulnerability** in the Security tab if it is shown. Do not include real customer data.

Rebuilding the whole record with write access to the folder is a known limit: keep the seal elsewhere.

Only the latest version is maintained.
