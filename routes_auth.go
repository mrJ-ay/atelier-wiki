package main

import (
	"net/http"
	"strings"

	"opennamu/route"

	"github.com/gin-gonic/gin"
)

func Register_auth_routes(r *gin.Engine) {
	r.GET("/login", func(c *gin.Context) {
		route_data := route.View_login_oneid(Make_route_config(c))
		Write_data(c, http.StatusOK, "text/html; charset=utf-8", []byte(route_data))
	})

	r.GET("/login/oneid", func(c *gin.Context) {
		route_data := route.View_login_oneid(Make_route_config(c))
		Write_data(c, http.StatusOK, "text/html; charset=utf-8", []byte(route_data))
	})

	r.GET("/login/oneid/callback", func(c *gin.Context) {
		route_data := route.View_login_oneid_callback(Make_route_config(c), c.Query("code"), c.Query("state"))
		Write_data(c, http.StatusOK, "text/html; charset=utf-8", []byte(route_data))
	})

	r.GET("/register", func(c *gin.Context) {
		route_data := route.View_login_oneid(Make_route_config(c))
		Write_data(c, http.StatusOK, "text/html; charset=utf-8", []byte(route_data))
	})

	r.POST("/register", func(c *gin.Context) {
		route_data := route.View_login_oneid(Make_route_config(c))
		Write_data(c, http.StatusOK, "text/html; charset=utf-8", []byte(route_data))
	})

	r.POST("/login", func(c *gin.Context) {
		route_data := route.View_login_oneid(Make_route_config(c))
		Write_data(c, http.StatusOK, "text/html; charset=utf-8", []byte(route_data))
	})

	r.GET("/logout", func(c *gin.Context) {
		route_data := route.View_login_logout(Make_route_config(c))
		Write_data(c, http.StatusOK, "text/html; charset=utf-8", []byte(route_data))
	})

	r.POST("/logout", func(c *gin.Context) {
		route_data := route.View_login_logout_post(Make_route_config(c))
		Write_data(c, http.StatusOK, "text/html; charset=utf-8", []byte(route_data))
	})

	r.GET("/user", func(c *gin.Context) {
		route_data := route.View_user_safe(Make_route_config(c), "")
		Write_data(c, http.StatusOK, "text/html; charset=utf-8", []byte(route_data))
	})

	r.GET("/user/*user_name", func(c *gin.Context) {
		route_data := route.View_user_safe(Make_route_config(c), strings.TrimPrefix(c.Param("user_name"), "/"))
		Write_data(c, http.StatusOK, "text/html; charset=utf-8", []byte(route_data))
	})
}
