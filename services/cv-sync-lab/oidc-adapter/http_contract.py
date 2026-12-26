"""WSGI route reference. Do not run publicly without TLS, rate controls and real deployment review."""
import json
from http.cookies import SimpleCookie,CookieError
from oidc_adapter import ApiError,check,callback_query,binding_cookie
LIMIT=32768
BASE_HEADERS=[("Cache-Control","no-store"),("Pragma","no-cache"),("Referrer-Policy","no-referrer"),
              ("X-Content-Type-Options","nosniff"),("Content-Security-Policy","default-src 'none'; frame-ancestors 'none'")]

class Router:
    def __init__(self,broker):self.b=broker
    def __call__(self,e,start_response):
        def answer(status,body=None,extra=None):
            data=b"" if body is None else json.dumps(body,separators=(",",":")).encode()
            labels={200:"OK",303:"See Other",400:"Bad Request",401:"Unauthorized",403:"Forbidden",404:"Not Found",409:"Conflict",413:"Payload Too Large",415:"Unsupported Media Type",429:"Too Many Requests",500:"Internal Server Error",502:"Bad Gateway",503:"Service Unavailable"}
            headers=BASE_HEADERS+[("Content-Type","application/json; charset=utf-8"),("Content-Length",str(len(data)))]+(extra or [])
            start_response(f"{status} {labels.get(status,'Error')}",headers);return [data]
        try:
            # Mount at configured HTTPS origin. Set wsgi.url_scheme only from trusted proxy/server config; never trust forwarded headers from client.
            check(e.get("wsgi.url_scheme")=="https",403,"https_required")
            path=e.get("PATH_INFO","");method=e.get("REQUEST_METHOD")
            if method=="POST":
                check(path in ["/v2/auth/linkedin/prepare","/v2/auth/linkedin/redeem"],404,"not_found")
                check(e.get("CONTENT_TYPE","").partition(";")[0]=="application/json",415,"json_required")
                try:n=int(e.get("CONTENT_LENGTH","0"))
                except (TypeError,ValueError):raise ApiError(400,"invalid_body") from None
                check(0<n<=LIMIT,413,"request_size")
                try:q=json.loads(e["wsgi.input"].read(n))
                except (ValueError,UnicodeError,RecursionError):raise ApiError(400,"invalid_body") from None
                check(isinstance(q,dict) and q.get("client") in ("web","android"),400,"invalid_body")
                origin=e.get("HTTP_ORIGIN")
                # No ambient Firebase-cookie authority: only explicit bearer ID token.
                # Web same-origin only, native has no Origin. No permissive CORS headers.
                if q["client"]=="web":check(origin==self.b.origin,403,"origin_mismatch")
                elif origin is not None:check(origin==self.b.origin,403,"origin_mismatch")
                a=e.get("HTTP_AUTHORIZATION","")
                check(not a or a.startswith("Bearer "),401,"firebase_sign_in_required");token=a[7:] if a else None
                if path.endswith("prepare"):
                    check(set(q) in ({"client","challenge","mode"},{"client","challenge","mode","confirmation"}),400,"invalid_body")
                    return answer(200,self.b.prepare(q["client"],q["challenge"],q["mode"],token,q.get("confirmation")))
                check(set(q) in ({"client","grant","verifier"},{"client","grant","verifier","confirmation"}),400,"invalid_body")
                return answer(200,self.b.redeem(q["client"],q["grant"],q["verifier"],token,q.get("confirmation")))
            if method=="GET" and path=="/v2/auth/linkedin/browser":
                q=callback_query(e.get("QUERY_STRING",""));check(set(q)=={"launch"},400,"invalid_launch")
                x=self.b.begin_browser(q["launch"])
                return answer(303,extra=[("Location",x["authorizationUrl"]),("Set-Cookie",binding_cookie(x["binding"]))])
            if method=="GET" and path=="/v2/auth/callback/linkedin":
                # Duplicate cookie keys rejected rather than silently picking last one.
                raw=e.get("HTTP_COOKIE","");chunks=[x.strip().partition("=")[0] for x in raw.split(";")]
                check(chunks.count("__Host-cv_oidc")==1,401,"invalid_callback")
                c=SimpleCookie()
                try:c.load(raw);binding=c["__Host-cv_oidc"].value
                except (CookieError,KeyError):raise ApiError(401,"invalid_callback") from None
                x=self.b.callback(callback_query(e.get("QUERY_STRING","")),binding)
                return answer(303,extra=[("Location",x["redirect"]),("Set-Cookie","__Host-cv_oidc=; Secure; HttpOnly; SameSite=Lax; Path=/; Max-Age=0")])
            return answer(404,{"error":"not_found"})
        except ApiError as ex:return answer(ex.status,{"error":ex.code})
        except Exception:return answer(500,{"error":"internal_error"})
