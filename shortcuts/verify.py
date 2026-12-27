"""Verify the embedded signature and compare the signed workflow with the public build.

This checks integrity and reproducibility. Apple Shortcuts handles signer trust at import.
"""
import plistlib
import struct
import sys

import lzfse
from cryptography import x509
from cryptography.hazmat.primitives import serialization

# python-aea uses the liblzfse module name. Both expose the same decompress API.
sys.modules["liblzfse"] = lzfse
import aea

with open(sys.argv[1], "rb") as template, open(sys.argv[2], "rb") as package:
    expected = plistlib.load(template)
    data = package.read()

assert data.startswith(b"AEA1")
size = struct.unpack_from("<I", data, 8)[0]
metadata = plistlib.loads(data[12:12 + size])
chain = [x509.load_der_x509_certificate(item) for item in metadata["SigningCertificateChain"]]
for cert, issuer in zip(chain, chain[1:]):
    cert.verify_directly_issued_by(issuer)
key = chain[0].public_key().public_bytes(serialization.Encoding.PEM,
                                          serialization.PublicFormat.SubjectPublicKeyInfo)
archive = aea.decode(data, signature_pub=key)
assert archive.count(b"Shortcut.wflow") == 1
workflow = plistlib.loads(archive[archive.index(b"bplist00"):])
for field in ("WFWorkflowActions", "WFWorkflowImportQuestions", "WFWorkflowTypes",
              "WFWorkflowInputContentItemClasses"):
    assert workflow[field] == expected[field], field
print("Verified signed actions and import questions")
