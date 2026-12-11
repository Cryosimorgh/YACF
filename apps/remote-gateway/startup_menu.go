package main

import (
	"bufio"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net"
	"net/url"
	"os"
	"path/filepath"
	"strconv"
	"strings"
)

type gatewayConfig struct {
	Mode string
	Listen string
	Advertised string
	Discover bool
	Stall int
	Grace int
	MaxWorkstations int
}

func defaultGatewayConfig() gatewayConfig {
	return gatewayConfig{Mode: "relay", Listen: "0.0.0.0:8789", Discover: true, Stall:120, Grace:90, MaxWorkstations:128}
}

func (c gatewayConfig) validate() error {
	switch c.Mode {case "relay", "overlay", "local": default: return errors.New("invalid connection mode")}
	host,port,e:=net.SplitHostPort(c.Listen)
	n,pe:=strconv.Atoi(port)
	if e!=nil||pe!=nil||n<0||n>65535||host=="" {return errors.New("listener must be IP or hostname:port (0 = automatic)")}
	if c.Advertised!="" {
		u,e:=url.Parse("https://"+c.Advertised)
		if e!=nil||u.Hostname()==""||u.User!=nil||u.Path!=""||u.RawQuery!=""||u.Fragment!="" {return errors.New("advertised address must be hostname or IP, optionally with port")}
	}
	if c.Stall<30||c.Grace<0||c.MaxWorkstations<1||c.MaxWorkstations>1024 {return errors.New("invalid gateway limits")}
	return nil
}

func readGatewayConfig(file string) (gatewayConfig,error) {
	c:=defaultGatewayConfig()
	b,e:=os.ReadFile(file)
	if os.IsNotExist(e) {return c,nil}
	if e!=nil {return c,e}
	if e=json.Unmarshal(b,&c);e!=nil {return defaultGatewayConfig(),e}
	if e=c.validate();e!=nil {return defaultGatewayConfig(),e}
	return c,nil
}

func saveGatewayConfig(file string,c gatewayConfig) error {
	if e:=c.validate();e!=nil{return e}
	if e:=os.MkdirAll(filepath.Dir(file),0700);e!=nil{return e}
	b,e:=json.MarshalIndent(c,"","  ");if e!=nil{return e}
	f,e:=os.CreateTemp(filepath.Dir(file),"gateway-settings-*.tmp");if e!=nil{return e}
	defer os.Remove(f.Name())
	if _,e=f.Write(b);e!=nil{f.Close();return e}
	if e=f.Close();e!=nil{return e}
	return os.Rename(f.Name(),file)
}

func gatewayMenu(in io.Reader,out io.Writer,c gatewayConfig,file string,lookup func()(string,error)) (gatewayConfig,bool,error) {
	r:=bufio.NewReader(in)
	ask:=func(prompt string)(string,error){
		fmt.Fprint(out,prompt)
		s,e:=r.ReadString('\n')
		if e!=nil&&len(s)==0{return "",e}
		return strings.TrimSpace(s),nil
	}
	fmt.Fprintln(out,"\nRimeForge Remote Gateway")
	public:="Not checked"
	if c.Discover {
		fmt.Fprintln(out,"Checking public IP...")
		if ip,e:=lookup();e==nil{public=ip}else{public="Unavailable: "+e.Error()}
	}
	for {
		host,port,_:=net.SplitHostPort(c.Listen)
		portLabel:=port
		if port=="0"||c.Mode=="overlay"{portLabel="Automatic (ephemeral)"}
		modeLabel:=map[string]string{"relay":"Shared HTTPS relay / direct","overlay":"Tailscale overlay (no router forwarding)","local":"Legacy single-PC"}[c.Mode]
		fmt.Fprintf(out,"\n=== Connection settings ===\n  Mode:       %s\n  Bind:       %s\n  Port:       %s\n  Public IP:  %s\n  Advertise:  %s\n\n",modeLabel,host,portLabel,public,c.Advertised)
		fmt.Fprintln(out,"  1  Start gateway\n  2  Connection mode\n  3  Port (fixed / automatic)\n  4  Bind address\n  5  Refresh public IP\n  6  Advertised address\n  7  Advanced settings\n  8  Save settings\n  9  Reset defaults\n  0  Exit")
		choice,e:=ask("\nSelect [1]: ");if e==io.EOF{return c,false,nil};if e!=nil{return c,false,e}
		switch choice {
		case "", "1":
			if e=c.validate();e!=nil{fmt.Fprintln(out,e);continue}
			if e=saveGatewayConfig(file,c);e!=nil{fmt.Fprintln(out,"Cannot save settings:",e);continue}
			return c,true,nil
		case "2":
			s,e:=ask("1 Shared relay/direct | 2 Tailscale overlay | 3 Legacy single-PC [Enter keeps current]: ");if e!=nil{return c,false,e}
			switch s{case "1":c.Mode="relay";case "2":c.Mode="overlay";fmt.Fprintln(out,"Requires connected Tailscale on PC and Android. Port is assigned automatically.");case "3":c.Mode="local";case "":default:fmt.Fprintln(out,"Invalid mode")}
		case "3":
			if c.Mode=="overlay"{fmt.Fprintln(out,"Overlay uses an OS-assigned port. Choose shared mode for a fixed port.");continue}
			s,e:=ask("Port 1–65535, or 0 for automatic: ");if e!=nil{return c,false,e}
			n,err:=strconv.Atoi(s);if err!=nil||n<0||n>65535{fmt.Fprintln(out,"Invalid port");continue}
			c.Listen=net.JoinHostPort(host,strconv.Itoa(n))
		case "4":
			if c.Mode=="overlay"{fmt.Fprintln(out,"Overlay binds to the Tailscale address.");continue}
			s,e:=ask("IP address [Enter keeps current]: ");if e!=nil{return c,false,e}
			if s!=""{if net.ParseIP(s)==nil{fmt.Fprintln(out,"Enter a valid IP address");continue};c.Listen=net.JoinHostPort(s,port)}
		case "5":
			fmt.Fprintln(out,"Checking public IP...")
			if ip,e:=lookup();e==nil{public=ip}else{public="Unavailable: "+e.Error()}
			fmt.Fprintln(out,"Public IP discovery does not establish inbound reachability.")
		case "6":
			s,e:=ask("Public hostname/IP[:port] (blank clears): ");if e!=nil{return c,false,e}
			old:=c.Advertised;c.Advertised=s
			if e=c.validate();e!=nil{c.Advertised=old;fmt.Fprintln(out,e)}
		case "7":
			fmt.Fprintf(out,"Discover public IP at startup: %t; stall: %ds; completion grace: %ds; max workstations: %d\n",c.Discover,c.Stall,c.Grace,c.MaxWorkstations)
			s,e:=ask("1 Toggle IP discovery | 2 Stall timeout | 3 Completion grace | 4 Max workstations: ");if e!=nil{return c,false,e}
			if s=="1"{c.Discover=!c.Discover;continue}
			if s!="2"&&s!="3"&&s!="4"{continue}
			v,e:=ask("Value: ");if e!=nil{return c,false,e};n,err:=strconv.Atoi(v);if err!=nil{fmt.Fprintln(out,"Invalid number");continue}
			old:=c
			switch s{case "2":c.Stall=n;case "3":c.Grace=n;case "4":c.MaxWorkstations=n}
			if e=c.validate();e!=nil{c=old;fmt.Fprintln(out,e)}
		case "8":
			if e=saveGatewayConfig(file,c);e!=nil{fmt.Fprintln(out,"Save failed:",e)}else{fmt.Fprintln(out,"Settings saved.")}
		case "9":c=defaultGatewayConfig()
		case "0":return c,false,nil
		default:fmt.Fprintln(out,"Invalid selection.")
		}
	}
}
