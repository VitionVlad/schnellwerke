diagnostic(off, derivative_uniformity);

struct ShadowMatricesInput
{
    shadowViews : array<mat4x4f, 100>,
    lightpos : array<vec4f, 100>,
    lightcol : array<vec4f, 100>,
}

struct MeshInput
{
    resolutions : vec4f,
    lightinfo : vec4f,
    t : mat4x4f,
    r : mat4x4f,
    s : mat4x4f,
    addinfo : vec4f,
    rtinfo : vec4f,
}

struct DefferedMatricesInput
{
    defferedMVP : array<mat4x4f, 10>,
    defferedMVPInverse : array<mat4x4f, 10>,
    deffpos : array<vec4f, 10>,
    deffrot : array<vec4f, 10>,
}

@group(0) @binding(1) var<uniform> smi : ShadowMatricesInput;
@group(0) @binding(0) var<uniform> mi : MeshInput;
@group(0) @binding(2) var<uniform> dmi : DefferedMatricesInput;
@group(0) @binding(6) var shadowTexture : texture_depth_2d_array;
@group(0) @binding(8) var attachmentSampler : sampler;
@group(0) @binding(5) var defferedDepthTexture : texture_depth_2d_array;
@group(0) @binding(4) var defferedTexture : texture_2d_array<f32>;
@group(0) @binding(3) var texTexture : texture_2d<f32>;
@group(0) @binding(7) var imageSampler : sampler;

var<private> gl_FragCoord : vec4f;
var<private> fuv : vec2f;
var<private> outColor : vec4f;
var<private> near : f32;
var<private> far : f32;

fn WorldPosFromDepth(depth : f32, uv : vec2f, inversemat : mat4x4f) -> vec3f
{
    let clipSpacePosition = vec4f(vec2f((uv.x * 2.0f) - 1.0f, 1.0f - (uv.y * 2.0f)), depth, 1.0f);
    var viewSpacePosition = inversemat * clipSpacePosition;
    viewSpacePosition /= vec4f(viewSpacePosition.w);
    return viewSpacePosition.xyz;
}

fn sdBoxXZ(p : vec2f, bmin : vec2f, bmax : vec2f) -> f32
{
    let center = (bmin + bmax) * 0.5f;
    let halfSize = (bmax - bmin) * 0.5f;
    let d = abs(p - center) - halfSize;
    return length(max(d, vec2f(0.0f))) + min(max(d.x, d.y), 0.0f);
}

fn BoundaryFogFactor(worldXZ : vec2f) -> f32
{
    let gridMin = mi.rtinfo.xyz;
    let gridSize = mi.addinfo.yzw;
    let bmin = gridMin.xz;
    let bmax = gridMin.xz + (gridSize.xz * mi.rtinfo.w);
    let fadeDist = 0.0599999986588954925537109375f * min(bmax.x - bmin.x, bmax.y - bmin.y);
    let param = worldXZ;
    let param_1 = bmin;
    let param_2 = bmax;
    let dist = sdBoxXZ(param, param_1, param_2);
    return smoothstep(-fadeDist, 0.0f, dist);
}

fn interleavedGradientNoise(p : vec2f) -> f32
{
    return fract(52.98291778564453125f * fract(dot(p, vec2f(0.067110560834407806396484375f, 0.005837149918079376220703125f))));
}

fn DistributionGGX(N : vec3f, H : vec3f, roughness : f32) -> f32
{
    let a = roughness * roughness;
    let a2 = a * a;
    let NdotH = max(dot(N, H), 0.0f);
    let NdotH2 = NdotH * NdotH;
    let num = a2;
    var denom = (NdotH2 * (a2 - 1.0f)) + 1.0f;
    denom = (3.1415927410125732421875f * denom) * denom;
    return num / denom;
}

fn GeometrySchlickGGX(NdotV : f32, roughness : f32) -> f32
{
    let r = roughness + 1.0f;
    let k = (r * r) / 8.0f;
    let num = NdotV;
    let denom = (NdotV * (1.0f - k)) + k;
    return num / denom;
}

fn GeometrySmith(N : vec3f, V : vec3f, L : vec3f, roughness : f32) -> f32
{
    let NdotV = max(dot(N, V), 0.0f);
    let NdotL = max(dot(N, L), 0.0f);
    let param = NdotV;
    let param_1 = roughness;
    let ggx2 = GeometrySchlickGGX(param, param_1);
    let param_2 = NdotL;
    let param_3 = roughness;
    let ggx1 = GeometrySchlickGGX(param_2, param_3);
    return ggx1 * ggx2;
}

fn fresnelSchlick(cosTheta : f32, F0 : vec3f) -> vec3f
{
    return F0 + ((vec3f(1.0f) - F0) * pow(clamp(1.0f - cosTheta, 0.0f, 1.0f), 5.0f));
}

fn shadowCoord(idx : i32, P : vec3f) -> vec4f
{
    let s = smi.shadowViews[idx] * vec4f(P, 1.0f);
    let iw = 1.0f / s.w;
    return vec4f((s.x * iw * 0.5f) + 0.5f, 0.5f - (s.y * iw * 0.5f), s.z * iw, s.w);
}

fn shadowFrustumMask(sc : vec4f, positional : bool) -> f32
{
    if (!positional)
    {
        return 1.0f;
    }
    let _307 = sc.w <= 0.0f;
    var _314 : bool;
    if (!_307)
    {
        _314 = sc.z > 1.0f;
    }
    else
    {
        _314 = _307;
    }
    var _322 : bool;
    if (!_314)
    {
        _322 = (sc.z < 0.0f);
    }
    else
    {
        _322 = _314;
    }
    if (_322)
    {
        return 0.0f;
    }
    let e = min(sc.xy, vec2f(1.0f) - sc.xy);
    return smoothstep(0.0f, 0.039999999105930328369140625f, min(e.x, e.y));
}

fn ShadowTexelWorldSize(M : mat4x4f, clipW : f32) -> f32
{
    let xScale = length(vec3f(M[0].x, M[1].x, M[2].x));
    return ((2.0f / mi.resolutions.z) * clipW) / max(xScale, 9.9999999747524270787835121154785e-07f);
}

fn shadowSoft(P : vec3f, N : vec3f, NdotL : f32, dPdx : vec3f, dPdy : vec3f, idx : i32, positional : bool, bias : f32) -> f32
{
    let param = idx;
    let param_1 = P;
    let baseSc = shadowCoord(param, param_1);
    let sinTheta = sqrt(max(1.0f - (NdotL * NdotL), 0.0f));
    let offset = (ShadowTexelWorldSize(smi.shadowViews[idx], baseSc.w) * 1.5f) * mix(0.5f, 1.0f, sinTheta);
    let shadowP = P + (N * offset);
    let sc = shadowCoord(param, shadowP);
    let param_2 = sc;
    let param_3 = positional;
    let mask = shadowFrustumMask(param_2, param_3);
    if (mask <= 0.0f)
    {
        return 0.0f;
    }
    let param_4 = idx;
    let param_5 = shadowP + dPdx;
    let gx = shadowCoord(param_4, param_5).xyz - sc.xyz;
    let param_6 = idx;
    let param_7 = shadowP + dPdy;
    let gy = shadowCoord(param_6, param_7).xyz - sc.xyz;
    let det = (gx.x * gy.y) - (gx.y * gy.x);
    var dzduv = vec2f(0.0f);
    if (abs(det) > 9.9999999600419720025001879548654e-13f)
    {
        dzduv = vec2f((gy.y * gx.z) - (gx.y * gy.z), (gx.x * gy.z) - (gy.x * gx.z)) / vec2f(det);
    }
    let radius = 2.0f / mi.resolutions.z;
    let param_8 = gl_FragCoord.xy;
    let rot = interleavedGradientNoise(param_8) * 6.283185482025146484375f;
    var dir = vec2f(cos(rot), sin(rot));
    var lit = 0.0f;
    for (var k = 0; k < 8; k++)
    {
        let r = sqrt((f32(k) + 0.5f) / 8.0f);
        let o = dir * (r * radius);
        let planeZ = clamp(dot(dzduv, o), -0.00150000001303851604461669921875f, 0.00150000001303851604461669921875f);
        let sd = textureSampleLevel(shadowTexture, attachmentSampler, sc.xy + o, idx, 0);
        lit += select(0.0f, 1.0f, ((sc.z + planeZ) - bias) < sd);
        dir = vec2f((dir.x * (-0.737368881702423095703125f)) - (dir.y * 0.675490319728851318359375f), (dir.x * 0.675490319728851318359375f) + (dir.y * (-0.737368881702423095703125f)));
    }
    return (lit / 8.0f) * mask;
}

fn shadowTap(P : vec3f, idx : i32, positional : bool) -> f32
{
    let param = idx;
    let param_1 = P;
    let sc = shadowCoord(param, param_1);
    let param_2 = sc;
    let param_3 = positional;
    let mask = shadowFrustumMask(param_2, param_3);
    if (mask <= 0.0f)
    {
        return 0.0f;
    }
    let sd = textureSampleLevel(shadowTexture, attachmentSampler, sc.xy, idx, 0);
    return select(0.0f, mask, (sc.z - 0.0f) < sd);
}

fn phaseHG(cosTheta : f32) -> f32
{
    let g2 = 0.122500002384185791015625f;
    return (1.0f - g2) / pow((1.0f + g2) - (0.699999988079071044921875f * cosTheta), 1.5f);
}

fn volumetricScatter(camPos : vec3f, P : vec3f, shIdx : i32, positional : bool, lightPos : vec3f, lightRadiance : vec3f, jitter : f32) -> vec3f
{
    let ray = P - camPos;
    var len = length(ray);
    if (len < 9.9999997473787516355514526367188e-05f)
    {
        return vec3f(0.0f);
    }
    let rd = ray / vec3f(len);
    len = min(len, 40.0f);
    if (positional)
    {
        let tc = clamp(dot(lightPos - camPos, rd), 0.0f, len);
        let dc = lightPos - (camPos + (rd * tc));
        let att = 1.0f / (dot(dc, dc) + 1.0f);
        if ((((max(lightRadiance.x, max(lightRadiance.y, lightRadiance.z)) * att) * 0.02500000037252902984619140625f) * len) < 0.0007999999797903001308441162109375f)
        {
            return vec3f(0.0f);
        }
    }
    let stepLen = len / 5.0f;
    var t = stepLen * jitter;
    var acc = 0.0f;
    var L : vec3f;
    for (var s = 0; s < 5; s++)
    {
        let p = camPos + (rd * t);
        var att_1 = 1.0f;
        if (positional)
        {
            let toL = lightPos - p;
            let d2 = dot(toL, toL);
            L = toL * inverseSqrt(max(d2, 9.9999999747524270787835121154785e-07f));
            att_1 = 1.0f / (d2 + 1.0f);
        }
        else
        {
            L = normalize(-lightPos);
        }
        let param = p;
        let param_1 = shIdx;
        let param_2 = positional;
        let param_3 = dot(rd, L);
        acc += ((shadowTap(param, param_1, param_2) * att_1) * phaseHG(param_3));
        t += stepLen;
    }
    return lightRadiance * ((acc * stepLen) * 0.02500000037252902984619140625f);
}

fn ACESFilm(x : vec3f) -> vec3f
{
    return clamp((x * ((x * 2.5099999904632568359375f) + vec3f(0.02999999932944774627685546875f))) / ((x * ((x * 2.4300000667572021484375f) + vec3f(0.589999973773956298828125f))) + vec3f(0.14000000059604644775390625f)), vec3f(0.0f), vec3f(1.0f));
}

fn PBR(norm : vec3f, albedo : vec3f, metallic : f32, roughness : ptr<function, f32>, ao : f32, WorldPos : vec3f) -> vec3f
{
    let N = normalize(norm);
    let camPos = dmi.deffpos[0].xyz;
    let V = normalize(camPos - WorldPos);
    (*roughness) = clamp((*roughness), 0.039999999105930328369140625f, 1.0f);
    let F0 = mix(vec3f(0.039999999105930328369140625f), albedo, vec3f(metallic));
    var Lo = vec3f(0.0f);
    var fog = vec3f(0.0f);
    let dPdx = dpdx(WorldPos);
    let dPdy = dpdy(WorldPos);
    let param = gl_FragCoord.xy + vec2f(17.0f, 31.0f);
    let jitter = interleavedGradientNoise(param);
    let lightCount = i32(mi.lightinfo.w);
    var scs = 0;
    var L : vec3f;
    for (var i = 0; i < lightCount; i++)
    {
        let positional = smi.lightpos[i].w == 1.0f;
        var shIdx = -1;
        if (smi.lightcol[i].w != 0.0f)
        {
            shIdx = scs;
            scs++;
        }
        var dist2 = 1.0f;
        if (positional)
        {
            let toL = smi.lightpos[i].xyz - WorldPos;
            dist2 = max(dot(toL, toL), 0.100000001490116119384765625f);
            L = normalize(toL);
        }
        else
        {
            L = normalize(-smi.lightpos[i].xyz);
        }
        var attenuation = 3.0f;
        if (positional)
        {
            attenuation = 2.0f / (1.0f + (dist2 * 0.0500000007450580596923828125f));
        }
        let radiance = smi.lightcol[i].xyz * attenuation;
        let NdotL = max(dot(N, L), 0.0f);
        if (NdotL > 0.0f)
        {
            let H = normalize(V + L);
            let param_1 = N;
            let param_2 = H;
            let param_3 = (*roughness);
            let NDF = DistributionGGX(param_1, param_2, param_3);
            let param_4 = N;
            let param_5 = V;
            let param_6 = L;
            let param_7 = (*roughness);
            let G = GeometrySmith(param_4, param_5, param_6, param_7);
            let param_8 = max(dot(H, V), 0.0f);
            let param_9 = F0;
            let F = fresnelSchlick(param_8, param_9);
            let kD = (vec3f(1.0f) - F) * (1.0f - metallic);
            let specular = (F * (NDF * G)) / vec3f(((4.0f * max(dot(N, V), 0.0f)) * NdotL) + 9.9999997473787516355514526367188e-05f);
            var shadow = 1.0f;
            if (shIdx >= 0)
            {
                let param_10 = WorldPos;
                let param_11 = N;
                let param_12 = NdotL;
                let param_13 = dPdx;
                let param_14 = dPdy;
                let param_15 = shIdx;
                let param_16 = positional;
                let param_17 = 0.0f;
                shadow = shadowSoft(param_10, param_11, param_12, param_13, param_14, param_15, param_16, param_17);
            }
            Lo += ((((((kD * albedo) / vec3f(3.1415927410125732421875f)) + specular) * radiance) * NdotL) * shadow);
        }
        if (shIdx >= 0)
        {
            let param_16 = camPos;
            let param_17 = WorldPos;
            let param_18 = shIdx;
            let param_19 = positional;
            let param_20 = smi.lightpos[i].xyz;
            let param_21 = (smi.lightcol[i].xyz * 3.0f) / vec3f(10.0f);
            let param_22 = jitter;
            fog += volumetricScatter(param_16, param_17, param_18, param_19, param_20, param_21, param_22);
        }
    }
    let ambient = (mix(vec3f(0.004999999888241291046142578125f), vec3f(0.012500000186264514923095703125f), vec3f((N.y * 0.5f) + 0.5f)) * albedo) * ao;
    var color = (ambient + Lo) + fog;
    let param_23 = color * 1.0f;
    color = ACESFilm(param_23);
    let param_24 = gl_FragCoord.xy + vec2f(5.0f, 11.0f);
    color += vec3f((interleavedGradientNoise(param_24) - 0.5f) / 255.0f);
    return color;
}

fn frag_main()
{
    near = 0.100000001490116119384765625f;
    far = 100.0f;
    let uv = fuv;
    let d = textureSampleLevel(defferedDepthTexture, attachmentSampler, uv, 0, 0);
    var albedo = textureSample(defferedTexture, attachmentSampler, vec3f(uv, 0.0f).xy, i32(round(vec3f(uv, 0.0f).z))).xyz;
    let rma = textureSample(defferedTexture, attachmentSampler, vec3f(uv, 1.0f).xy, i32(round(vec3f(uv, 1.0f).z)));
    let normal = textureSample(defferedTexture, attachmentSampler, vec3f(uv, 2.0f).xy, i32(round(vec3f(uv, 2.0f).z))).xyz;
    let param = d;
    let param_1 = uv;
    let param_2 = dmi.defferedMVPInverse[0];
    let wrldpos = WorldPosFromDepth(param, param_1, param_2);
    let param_3 = wrldpos.xz;
    let fog = BoundaryFogFactor(param_3);
    albedo = mix(albedo, vec3f(0.004999999888241291046142578125f, 0.004999999888241291046142578125f, 0.012500000186264514923095703125f), vec3f(fog));
    let param_4 = normal;
    let param_5 = albedo;
    let param_6 = rma.x;
    var param_7 = rma.y;
    let param_8 = 1.0f;
    let param_9 = wrldpos;
    let _1219 = PBR(param_4, param_5, param_6, &param_7, param_8, param_9);
    var op = vec4f(_1219, 1.0f);
    let hlighted = rma.w > 0.100000001490116119384765625f;
    let fac = select(1.0f, 0.85000002384185791015625f, hlighted);
    albedo = select(albedo, vec3f(1.0f), vec3<bool>(rma.w > 1.0f));
    op = mix(vec4f(albedo, 1.0f), op, vec4f(fac));
    outColor = op;
}

struct SPIRV_Cross_Input
{
    @location(0) fuv : vec2f,
    @builtin(position) gl_FragCoord : vec4f,
}

struct SPIRV_Cross_Output
{
    @location(0) outColor : vec4f,
}

@fragment
fn main(stage_input : SPIRV_Cross_Input) -> SPIRV_Cross_Output
{
    fuv = stage_input.fuv;
    gl_FragCoord = stage_input.gl_FragCoord;
    frag_main();
    var stage_output : SPIRV_Cross_Output;
    stage_output.outColor = outColor;
    return stage_output;
}
