package main

import (
	"context"
	"crypto/ed25519"
	"crypto/rand"
	"crypto/x509"
	"encoding/pem"
	"errors"
	"flag"
	"fmt"
	"os"
	"path/filepath"
)

const (
	privateKeyFile   = "admission-private.pem"
	publicKeyFile    = "admission-public.pem"
	privateFileMode  = 0o600
	publicFileMode   = 0o644
	keyDirectoryMode = 0o755
)

func createKey(flags *flag.FlagSet) action {
	directory := flags.String("directory", "", "where the keys are written")
	return func(context.Context, []string) error { return createAdmissionKey(*directory) }
}

// createAdmissionKey never replaces a key that is already there, because that
// would lock out everybody who holds a token signed with it.
func createAdmissionKey(directory string) error {
	if directory == "" {
		return errUsage
	}
	if err := os.MkdirAll(directory, keyDirectoryMode); err != nil {
		return err
	}
	publicKey, privateKey, err := ed25519.GenerateKey(rand.Reader)
	if err != nil {
		return err
	}
	encodedPrivate, err := x509.MarshalPKCS8PrivateKey(privateKey)
	if err != nil {
		return err
	}
	encodedPublic, err := x509.MarshalPKIXPublicKey(publicKey)
	if err != nil {
		return err
	}
	file, err := os.OpenFile(filepath.Join(directory, privateKeyFile), os.O_WRONLY|os.O_CREATE|os.O_EXCL, privateFileMode)
	if errors.Is(err, os.ErrExist) {
		fmt.Println("the admission key already exists")
		return nil
	}
	if err != nil {
		return err
	}
	if err := errors.Join(pem.Encode(file, &pem.Block{Type: "PRIVATE KEY", Bytes: encodedPrivate}), file.Close()); err != nil {
		return err
	}
	return os.WriteFile(filepath.Join(directory, publicKeyFile), pem.EncodeToMemory(&pem.Block{Type: "PUBLIC KEY", Bytes: encodedPublic}), publicFileMode)
}
