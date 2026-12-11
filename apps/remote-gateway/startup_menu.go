package main

import (
	"bufio"
	"context"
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
	"time"
)

type gatewayConfig struct {
	Mode string
	Listen string
	Advertised string
	Discover bool
	Stall int
	Grace int
	MaxWorkstations int
	RetryAttempts int
	RetryDelaySeconds int
	AutoUpdate bool
	LocalExtensionPort int
}

func defaultGatewayConfig() gatewayConfig {
	return gatewayConfig{Mode: "overlay", Listen: "0.0.0.0:8789", Discover: true, Stall:120, Grace:90, MaxWorkstations:128, RetryAttempts:3, RetryDelaySeconds:1, LocalExtensionPort:8791}
}

func (c gatewayConfig) validate() error {
	switch c.Mode {case "relay", "overlay", "local", "lan": default: return errors.New("invalid connection mode")}
	host,port,e:=net.SplitHostPort(c.Listen)
	n,pe:=strconv.Atoi(port)
	if e!=nil||pe!=nil||n<0||n>65535||host=="" {return errors.New("listener must be IP or hostname:port (0 = automatic)")}
	if c.Advertised!="" {
		u,e:=url.Parse("https://"+c.Advertised)
		if e!=nil||u.Hostname()==""||u.User!=nil||u.Path!=""||u.RawQuery!=""||u.Fragment!="" {return errors.New("advertised address must be hostname or IP, optionally with port")}
	}
	if c.Stall<30||c.Grace<0||c.MaxWorkstations<1||c.MaxWorkstations>1024 {return errors.New("invalid gateway limits")}
	if c.RetryAttempts<1||c.RetryAttempts>5||c.RetryDelaySeconds<0||c.RetryDelaySeconds>10{return errors.New("retry attempts must be 1–5; delay 0–10 seconds")}
	if c.LocalExtensionPort<0||c.LocalExtensionPort>65535{return errors.New("local extension port must be 0–65535 (0 disables)")}
	if c.Mode!="local"&&c.LocalExtensionPort!=0&&n==c.LocalExtensionPort&&(net.ParseIP(host)==nil||net.ParseIP(host).IsUnspecified()||net.ParseIP(host).IsLoopback())&&c.Mode!="overlay"&&c.Mode!="lan"{return errors.New("local extension port must differ from the wildcard/loopback relay port")}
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

func retryGateway[T any](c gatewayConfig,out io.Writer,operation func()(T,error),sleep func(time.Duration)) (T,error) {
	var value T
	var err error
	for attempt:=1;attempt<=c.RetryAttempts;attempt++ {
		value,err=operation();if err==nil{return value,nil}
		fmt.Fprintf(out,"Attempt %d/%d failed: %v\n",attempt,c.RetryAttempts,err)
		if attempt<c.RetryAttempts {sleep(time.Duration(c.RetryDelaySeconds)*time.Second)}
	}
	return value,err
}

func gatewayMenu(in io.Reader,out io.Writer,c gatewayConfig,file string,lookup func()(string,error), updaters ...*gatewayUpdater) (gatewayConfig,bool,error) {
	var updater *gatewayUpdater
	if len(updaters)>0 {updater=updaters[0]}
	r,ok:=in.(*bufio.Reader);if !ok{r=bufio.NewReader(in)}
	lookupWithRetry:=func()(string,error){return retryGateway(c,out,lookup,time.Sleep)}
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
		if ip,e:=lookupWithRetry();e==nil{public=ip}else{public="Unavailable: "+e.Error()}
	}
	for {
		host,port,_:=net.SplitHostPort(c.Listen)
		portLabel:=port
		if port=="0"{portLabel="Automatic (ephemeral)"}
		modeLabel:=map[string]string{"relay":"Already-reachable hosted HTTPS relay","overlay":"No router changes — Tailscale (recommended)","lan":"Local network only","local":"Legacy single-PC"}[c.Mode]
		if c.Mode=="overlay"{host="Tailscale interface (automatic)"}
		fmt.Fprintf(out,"\n=== Connection settings ===\n  Mode:       %s\n  Bind:       %s\n  Port:       %s\n  Public IP:  %s\n  Advertise:  %s\n  Retry:      %d attempts, %ds delay\n  Auto-update: %t (%s)\n  Local extension port: %d (0 disables)\n\n",modeLabel,host,portLabel,public,c.Advertised,c.RetryAttempts,c.RetryDelaySeconds,c.AutoUpdate,gatewayVersion,c.LocalExtensionPort)
		if c.Mode=="overlay"{fmt.Fprintln(out,"No inbound router access needed. PC and Android must be connected to the same authorized tailnet.")}else if c.Mode=="relay"||c.Mode=="local"{fmt.Fprintln(out,"This is not NAT traversal. For remote use without router changes, choose Connection mode → Tailscale or use an already-reachable hosted relay.")}else{fmt.Fprintln(out,"LAN only: both devices need access to the local network. This is not internet NAT traversal.")}
		fmt.Fprintln(out,"  1  Start gateway\n  2  Connection mode\n  3  Port (fixed / automatic)\n  4  Bind address\n  5  Refresh public IP\n  6  Advertised address\n  7  Advanced settings\n  8  Save settings\n  9  Reset defaults\n  R  Retry public IP lookup\n  U  Check for relay updates\n  A  Toggle automatic updates\n  D  Discard staged update\n  L  Local extension port (fixed)\n  0  Exit")
		choice,e:=ask("\nSelect [1]: ");if e==io.EOF{return c,false,nil};if e!=nil{return c,false,e}
		switch choice {
		case "", "1":
			if e=c.validate();e!=nil{fmt.Fprintln(out,e);continue}
			if e=saveGatewayConfig(file,c);e!=nil{fmt.Fprintln(out,"Cannot save settings:",e);continue}
			return c,true,nil
		case "2":
			s,e:=ask("1 Already-reachable hosted relay | 2 No router changes (Tailscale) | 3 Legacy single-PC | 4 LAN only [Enter keeps current]: ");if e!=nil{return c,false,e}
			switch s{case "1":c.Mode="relay";case "2":c.Mode="overlay";fmt.Fprintln(out,"Requires connected Tailscale on PC and Android. A fixed port preserves pairing across restarts.");case "3":c.Mode="local";case "4":c.Mode="lan";case "":default:fmt.Fprintln(out,"Invalid mode")}
		case "3":
			s,e:=ask("Port 1–65535, or 0 for automatic: ");if e!=nil{return c,false,e}
			n,err:=strconv.Atoi(s);if err!=nil||n<0||n>65535{fmt.Fprintln(out,"Invalid port");continue}
			oldHost,_,_:=net.SplitHostPort(c.Listen)
			c.Listen=net.JoinHostPort(oldHost,strconv.Itoa(n))
		case "4":
			if c.Mode=="overlay"{fmt.Fprintln(out,"Overlay binds to the Tailscale address.");continue}
			s,e:=ask("IP address [Enter keeps current]: ");if e!=nil{return c,false,e}
			if s!=""{if net.ParseIP(s)==nil{fmt.Fprintln(out,"Enter a valid IP address");continue};c.Listen=net.JoinHostPort(s,port)}
		case "5", "r", "R":
			fmt.Fprintln(out,"Checking public IP...")
			if ip,e:=lookupWithRetry();e==nil{public=ip}else{public="Unavailable: "+e.Error()}
			fmt.Fprintln(out,"Public IP is informational only. It is not a pairing endpoint and does not establish inbound reachability.")
		case "6":
			if c.Mode=="overlay"||c.Mode=="lan"{fmt.Fprintln(out,"This mode uses its actual interface endpoint; a public advertised address is not used.");continue}
			s,e:=ask("Public hostname/IP[:port] (blank clears): ");if e!=nil{return c,false,e}
			old:=c.Advertised;c.Advertised=s
			if e=c.validate();e!=nil{c.Advertised=old;fmt.Fprintln(out,e)}
		case "7":
			fmt.Fprintf(out,"Discover public IP at startup: %t; stall: %ds; completion grace: %ds; max workstations: %d\n",c.Discover,c.Stall,c.Grace,c.MaxWorkstations)
			s,e:=ask("1 Toggle IP discovery | 2 Stall timeout | 3 Completion grace | 4 Max workstations | 5 Retry attempts | 6 Retry delay: ");if e!=nil{return c,false,e}
			if s=="1"{c.Discover=!c.Discover;continue}
			if s!="2"&&s!="3"&&s!="4"&&s!="5"&&s!="6"{continue}
			v,e:=ask("Value: ");if e!=nil{return c,false,e};n,err:=strconv.Atoi(v);if err!=nil{fmt.Fprintln(out,"Invalid number");continue}
			old:=c
			switch s{case "2":c.Stall=n;case "3":c.Grace=n;case "4":c.MaxWorkstations=n;case "5":c.RetryAttempts=n;case "6":c.RetryDelaySeconds=n}
			if e=c.validate();e!=nil{c=old;fmt.Fprintln(out,e)}
		case "8":
			if e=saveGatewayConfig(file,c);e!=nil{fmt.Fprintln(out,"Save failed:",e)}else{fmt.Fprintln(out,"Settings saved.")}
		case "a", "A":
			c.AutoUpdate=!c.AutoUpdate
			if e=saveGatewayConfig(file,c);e!=nil{c.AutoUpdate=!c.AutoUpdate;fmt.Fprintln(out,"Save failed:",e)}else{fmt.Fprintln(out,"Automatic updates:",c.AutoUpdate)}
		case "u", "U":
			if updater==nil{fmt.Fprintln(out,"Updater unavailable");continue}
			ctx,cancel:=context.WithTimeout(context.Background(),3*time.Minute)
			tag,e:=updater.checkAndStage(ctx);cancel()
			if e!=nil{fmt.Fprintln(out,"Update check failed:",e);continue}
			if tag==""{fmt.Fprintln(out,"No newer eligible release to download.")}else{fmt.Fprintln(out,"Verified update staged:",tag)}
			if e=saveGatewayConfig(file,c);e!=nil{fmt.Fprintln(out,"Save failed:",e);continue}
			if p,e:=updater.pending();e==nil&&gatewayBuildNumber(p.Tag)>gatewayBuildNumber(gatewayVersion){fmt.Fprintln(out,"Select Start gateway to apply the staged version.")}
		case "d", "D":
			if updater==nil{fmt.Fprintln(out,"Updater unavailable");continue}
			if e=os.Remove(filepath.Join(updater.dir,"pending.json"));e!=nil&&!os.IsNotExist(e){fmt.Fprintln(out,"Discard failed:",e)}else{fmt.Fprintln(out,"Staged update discarded; original launcher retained.")}
		case "l", "L":
			if c.Mode=="local"{fmt.Fprintln(out,"Legacy mode has its own desktop listener. Use shared relay mode for a separate TLS extension port.");continue}
			s,e:=ask("Fixed loopback HTTPS extension port (0 disables): ");if e!=nil{return c,false,e}
			n,err:=strconv.Atoi(s);if err!=nil||n<0||n>65535{fmt.Fprintln(out,"Invalid port");continue}
			old:=c.LocalExtensionPort;c.LocalExtensionPort=n
			if e=c.validate();e!=nil{c.LocalExtensionPort=old;fmt.Fprintln(out,e)}
		case "9":c=defaultGatewayConfig()
		case "0":return c,false,nil
		default:fmt.Fprintln(out,"Invalid selection.")
		}
	}
}
