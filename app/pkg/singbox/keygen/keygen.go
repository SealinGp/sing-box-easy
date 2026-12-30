// Package keygen creates key material for inbound TLS, in the encodings that
// `sing-box generate reality-keypair` and `sing-box generate tls-keypair` print.
package keygen

import (
	"crypto/ecdh"
	"crypto/ecdsa"
	"crypto/elliptic"
	"crypto/rand"
	"crypto/x509"
	"crypto/x509/pkix"
	"encoding/base64"
	"encoding/pem"
	"math/big"
	"net"
	"strings"
	"time"

	"github.com/SealinGp/sing-box-easy/app/pkg/fault"
)

// Self-signed certificates are pinned by the client, so a short lifetime would
// only break every client at once.
const certificateYears = 10

const maxServerName = 253

type RealityKeyPair struct {
	PrivateKey string `json:"private_key"`
	PublicKey  string `json:"public_key"`
}

// Reality derives the public key of privateKey, or creates a new pair when it
// is empty. Clients need the public key, which the inbound does not store.
func Reality(privateKey string) (RealityKeyPair, error) {
	var key *ecdh.PrivateKey
	var err error
	if privateKey == "" {
		key, err = ecdh.X25519().GenerateKey(rand.Reader)
	} else {
		var raw []byte
		if raw, err = base64.RawURLEncoding.DecodeString(privateKey); err == nil {
			key, err = ecdh.X25519().NewPrivateKey(raw)
		}
		if err != nil {
			return RealityKeyPair{}, fault.New(fault.Input, "invalid Reality private key")
		}
	}
	if err != nil {
		return RealityKeyPair{}, err
	}
	return RealityKeyPair{
		PrivateKey: base64.RawURLEncoding.EncodeToString(key.Bytes()),
		PublicKey:  base64.RawURLEncoding.EncodeToString(key.PublicKey().Bytes()),
	}, nil
}

type Certificate struct {
	Certificate []string  `json:"certificate"`
	Key         []string  `json:"key"`
	Expires     time.Time `json:"expires"`
}

// SelfSigned creates a certificate as inline PEM lines, which needs no files.
func SelfSigned(serverName string) (Certificate, error) {
	serverName = strings.TrimSpace(serverName)
	if serverName == "" || len(serverName) > maxServerName || strings.ContainsAny(serverName, " \t\r\n/") {
		return Certificate{}, fault.New(fault.Input, "a valid server name is required")
	}
	private, err := ecdsa.GenerateKey(elliptic.P256(), rand.Reader)
	if err != nil {
		return Certificate{}, err
	}
	serial, err := rand.Int(rand.Reader, new(big.Int).Lsh(big.NewInt(1), 127))
	if err != nil {
		return Certificate{}, err
	}
	now := time.Now()
	template := &x509.Certificate{
		SerialNumber:          serial,
		Subject:               pkix.Name{CommonName: serverName},
		NotBefore:             now.Add(-time.Hour), // tolerate a slow client clock
		NotAfter:              now.AddDate(certificateYears, 0, 0),
		KeyUsage:              x509.KeyUsageDigitalSignature,
		ExtKeyUsage:           []x509.ExtKeyUsage{x509.ExtKeyUsageServerAuth},
		BasicConstraintsValid: true,
	}
	if ip := net.ParseIP(serverName); ip != nil {
		template.IPAddresses = []net.IP{ip}
	} else {
		template.DNSNames = []string{serverName}
	}
	der, err := x509.CreateCertificate(rand.Reader, template, template, private.Public(), private)
	if err != nil {
		return Certificate{}, fault.New(fault.Input, "a valid server name is required")
	}
	key, err := x509.MarshalPKCS8PrivateKey(private)
	if err != nil {
		return Certificate{}, err
	}
	return Certificate{
		Certificate: pemLines("CERTIFICATE", der),
		Key:         pemLines("PRIVATE KEY", key),
		Expires:     template.NotAfter,
	}, nil
}

func pemLines(kind string, der []byte) []string {
	return strings.Split(strings.TrimSpace(string(pem.EncodeToMemory(&pem.Block{Type: kind, Bytes: der}))), "\n")
}
