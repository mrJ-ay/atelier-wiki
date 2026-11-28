package route

import (
	"bytes"
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	stdjson "encoding/json"
	"io"
	"net/http"
	"net/url"
	"os"
	"strings"
	"time"

	"opennamu/route/tool"
)

func oneidBaseURL() string {
	u := strings.TrimSpace(os.Getenv("ONEID_URL"))
	if u == "" {
		u = "https://oneid-ruddy.vercel.app"
	}
	return strings.TrimRight(u, "/")
}

func oneidClientID() string {
	c := strings.TrimSpace(os.Getenv("ONEID_CLIENT_ID"))
	if c == "" {
		c = "atelier-wiki"
	}
	return c
}

func oneidCallbackURL() string {
	base := strings.TrimSpace(os.Getenv("WIKI_BASE_URL"))
	if base != "" {
		return strings.TrimRight(base, "/") + "/login/oneid/callback"
	}
	return "https://atelier-wiki.onrender.com/login/oneid/callback"
}

func randomBase64URL(n int) string {
	b := make([]byte, n)
	_, _ = rand.Read(b)
	return base64.RawURLEncoding.EncodeToString(b)
}

func View_login_oneid(config tool.Config) string {
	if !tool.IP_or_user(config.IP) {
		return tool.Get_redirect("/user")
	}

	verifier := randomBase64URL(32)
	state := randomBase64URL(24)
	sum := sha256.Sum256([]byte(verifier))
	challenge := base64.RawURLEncoding.EncodeToString(sum[:])

	config.Session.Set("oneid_verifier", verifier)
	config.Session.Set("oneid_state", state)
	_ = config.Session.Save()

	q := url.Values{}
	q.Set("client_id", oneidClientID())
	q.Set("redirect_uri", oneidCallbackURL())
	q.Set("code_challenge", challenge)
	q.Set("state", state)

	return tool.Get_redirect(oneidBaseURL() + "/login.html?" + q.Encode())
}

func View_login_oneid_callback(config tool.Config, code string, state string) string {
	db := tool.DB_connect()
	defer tool.DB_close(db)

	if code == "" {
		return tool.Get_redirect("/")
	}

	verifier, _ := config.Session.Get("oneid_verifier").(string)
	expectedState, _ := config.Session.Get("oneid_state").(string)
	config.Session.Delete("oneid_verifier")
	config.Session.Delete("oneid_state")
	_ = config.Session.Save()

	if verifier == "" || (expectedState != "" && state != expectedState) {
		return tool.Get_redirect("/login/oneid")
	}

	tokenReqBody, _ := stdjson.Marshal(map[string]string{
		"grant_type":    "authorization_code",
		"code":          code,
		"client_id":     oneidClientID(),
		"redirect_uri":  oneidCallbackURL(),
		"code_verifier": verifier,
	})

	client := &http.Client{Timeout: 8 * time.Second}
	tokenResp, err := client.Post(oneidBaseURL()+"/api/oauth/token", "application/json", bytes.NewReader(tokenReqBody))
	if err != nil {
		return tool.Get_error_page(db, config, "other")
	}
	defer tokenResp.Body.Close()

	tokenRaw, _ := io.ReadAll(tokenResp.Body)
	var tokenData struct {
		AccessToken string `json:"access_token"`
	}
	if tokenResp.StatusCode != http.StatusOK || stdjson.Unmarshal(tokenRaw, &tokenData) != nil || tokenData.AccessToken == "" {
		return tool.Get_error_page(db, config, "other")
	}

	meReq, _ := http.NewRequest("GET", oneidBaseURL()+"/api/auth/me", nil)
	meReq.Header.Set("Authorization", "Bearer "+tokenData.AccessToken)
	meResp, err := client.Do(meReq)
	if err != nil {
		return tool.Get_error_page(db, config, "other")
	}
	defer meResp.Body.Close()

	meRaw, _ := io.ReadAll(meResp.Body)
	var me struct {
		ID       string `json:"id"`
		Username string `json:"username"`
		Nickname string `json:"nickname"`
		Role     string `json:"role"`
		IsAdmin  bool   `json:"is_admin"`
	}
	if meResp.StatusCode != http.StatusOK || stdjson.Unmarshal(meRaw, &me) != nil || me.Username == "" {
		return tool.Get_error_page(db, config, "other")
	}

	wikiID := strings.TrimSpace(me.Nickname)
	if wikiID == "" {
		wikiID = me.Username
	}

	var existing string
	_ = db.QueryRow(tool.DB_change("SELECT id FROM user_set WHERE id = ? LIMIT 1"), wikiID).Scan(&existing)
	if existing == "" {
		randPass := randomBase64URL(24) + "A1!"
		_ = Api_add_user_invite(config, wikiID, randPass, "", "", "")
		if me.IsAdmin || me.Role == "admin" {
			_, _ = db.Exec(tool.DB_change("UPDATE user_set SET data = 'owner' WHERE id = ? AND name = 'acl'"), wikiID)
		}
	}

	if !tool.Get_auth_info(db, wikiID)["login_available"] {
		return tool.Get_error_page(db, config, "ban")
	}

	config.Session.Set("id", wikiID)
	_ = config.Session.Save()
	Api_record_user_agent_post(config, wikiID)
	return tool.Get_redirect("/")
}
