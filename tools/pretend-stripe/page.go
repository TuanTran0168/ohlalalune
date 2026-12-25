package main

import (
	"html/template"
	"net/http"
)

var page = template.Must(template.New("page").Parse(`<!doctype html>
<html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width">
<title>Pretended payment</title>
<style>
body { font: 16px/1.5 system-ui; max-width: 26rem; margin: 12vh auto; padding: 0 1rem; }
button { display: block; width: 100%; margin: .5rem 0; padding: .75rem; font: inherit; }
</style>
<h1>{{.Name}}</h1>
<p><strong>{{.Amount}} {{.Currency}}</strong></p>
<p>This is a pretended gateway on your own machine. There is no card and no money.</p>
{{if .IsOpen}}
{{if .WasDeclined}}<p role="alert">The card was declined.</p>{{end}}
<form method="post">
<button name="card" value="good">Pay</button>
<button name="card" value="declined">Pay with a card that is declined</button>
<button name="card" value="no_refunds">Pay with a card that takes no refunds</button>
</form>
<p><a href="{{.CancelURL}}">Go back without paying</a></p>
{{else}}<p>This page is closed.</p>{{end}}
</html>`))

func (bank *bank) showPage(response http.ResponseWriter, request *http.Request) {
	bank.draw(response, request, false)
}

func (bank *bank) draw(response http.ResponseWriter, request *http.Request, wasDeclined bool) {
	bank.guard.Lock()
	found, trouble := bank.find(request.PathValue("id"))
	if trouble != nil {
		bank.guard.Unlock()
		http.NotFound(response, request)
		return
	}
	shown := map[string]any{
		"Name": found.name, "Amount": found.AmountTotal, "Currency": found.Currency, "CancelURL": found.cancelURL,
		"IsOpen": found.Status == "open", "WasDeclined": wasDeclined,
	}
	bank.guard.Unlock()
	response.Header().Set("Content-Type", "text/html; charset=utf-8")
	_ = page.Execute(response, shown)
}

func (bank *bank) pressButton(response http.ResponseWriter, request *http.Request) {
	card := request.PostFormValue("card")
	if card == "declined" {
		bank.draw(response, request, true)
		return
	}
	bank.guard.Lock()
	found, trouble := bank.find(request.PathValue("id"))
	if trouble != nil || found.Status != "open" {
		bank.guard.Unlock()
		bank.draw(response, request, false)
		return
	}
	found.Status, found.PaymentStatus, found.PaymentIntent, found.URL = "complete", "paid", newID("pi"), ""
	found.refusesRefunds = card == "no_refunds"
	bank.bell.ring("checkout.session.completed", *found)
	successURL := found.successURL
	bank.guard.Unlock()
	http.Redirect(response, request, successURL, http.StatusSeeOther)
}
