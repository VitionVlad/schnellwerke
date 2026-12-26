diagnostic(off, derivative_uniformity);

struct BRDFSample
{
    direction : vec3f,
    weight : vec3f,
    pdf : f32,
}

struct DefferedMatricesInput
{
    defferedMVP : array<mat4x4f, 10>,
    defferedMVPInverse : array<mat4x4f, 10>,
    deffpos : array<vec4f, 10>,
    deffrot : array<vec4f, 10>,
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

struct ShadowMatricesInput
{
    shadowViews : array<mat4x4f, 100>,
    lightpos : array<vec4f, 100>,
    lightcol : array<vec4f, 100>,
}

@group(0) @binding(2) var<uniform> dmi : DefferedMatricesInput;
@group(0) @binding(0) var<uniform> mi : MeshInput;
@group(0) @binding(1) var<uniform> smi : ShadowMatricesInput;
@group(0) @binding(4) var defferedTexture : texture_2d_array<f32>;
@group(0) @binding(8) var attachmentSampler : sampler;
@group(0) @binding(5) var defferedDepthTexture : texture_2d_array<f32>;
@group(0) @binding(6) var shadowTexture : texture_2d_array<f32>;
@group(0) @binding(3) var texTexture : texture_3d<f32>;
@group(0) @binding(9) var noiseTexture : texture_2d_array<f32>;
@group(0) @binding(7) var imageSampler : sampler;
@group(0) @binding(10) var noiseSampler : sampler;

var<private> fuv : vec2f;
var<private> outColor : vec4f;

fn SampleMaterial(uv : vec2f) -> vec4f
{
    return textureSample(defferedTexture, attachmentSampler, vec3f(uv, 1.0f).xy, i32(round(vec3f(uv, 1.0f).z)));
}

fn SampleAlbedo(uv : vec2f) -> vec3f
{
    return textureSample(defferedTexture, attachmentSampler, vec3f(uv, 0.0f).xy, i32(round(vec3f(uv, 0.0f).z))).xyz;
}

fn get_raydir(uv : vec2f, fov : f32, camForward : ptr<function, vec3f>, camRight : ptr<function, vec3f>, camUp : ptr<function, vec3f>) -> vec3f
{
    let pitch = dmi.deffrot[0].x;
    let yaw = dmi.deffrot[0].y;
    (*camForward) = normalize(vec3f(cos(pitch) * sin(yaw), -sin(pitch), (-cos(pitch)) * cos(yaw)));
    let worldUp = vec3f(0.0f, 1.0f, 0.0f);
    (*camRight) = normalize(cross((*camForward), worldUp));
    (*camUp) = normalize(cross((*camRight), (*camForward)));
    let screen = (uv * 2.0f) - vec2f(1.0f);
    let aspect = mi.resolutions.x / mi.resolutions.y;
    let tanHalfFov = tan(radians(fov) * 0.5f);
    return normalize(((*camForward) + ((((*camRight) * screen.x) * aspect) * tanHalfFov)) + (((*camUp) * screen.y) * tanHalfFov));
}

fn SampleDepth(uv : vec2f) -> f32
{
    return textureSample(defferedDepthTexture, attachmentSampler, vec3f(uv, 0.0f).xy, i32(round(vec3f(uv, 0.0f).z))).x;
}

fn WorldPosFromDepth(depth : f32, uv : vec2f, inversemat : mat4x4f) -> vec3f
{
    let clip = vec4f((uv * 2.0f) - vec2f(1.0f), depth, 1.0f);
    let world = inversemat * clip;
    return world.xyz / vec3f(world.w);
}

fn ShadowProject(worldPos : vec3f, si : i32, depthBias : f32, pcfRadius : i32) -> f32
{
    let M = smi.shadowViews[si];
    let smv = M * vec4f(worldPos, 1.0f);
    if (smv.w <= 0.0f)
    {
        return 0.0f;
    }
    let ndc = smv.xyz / vec3f(smv.w);
    let _474 = (ndc.z < 0.0f);
    var _481 : bool;
    if (!_474)
    {
        _481 = ndc.z > 1.0f;
    }
    else
    {
        _481 = _474;
    }
    if (_481)
    {
        return 0.0f;
    }
    let uv = (ndc.xy * 0.5f) + vec2f(0.5f);
    let edgeDist = min(uv, vec2f(1.0f) - uv);
    let fade = smoothstep(0.0f, 0.039999999105930328369140625f, min(edgeDist.x, edgeDist.y));
    if (fade <= 0.0f)
    {
        return 0.0f;
    }
    let texel = 1.0f / mi.resolutions.z;
    var lit = 0.0f;
    var taps = 0;
    let _518 = -pcfRadius;
    for (var y = _518; y <= pcfRadius; y++)
    {
        let _529 = -pcfRadius;
        for (var x = _529; x <= pcfRadius; x++)
        {
            let tap = uv + (vec2f(f32(x), f32(y)) * texel);
            let sd = textureSample(shadowTexture, attachmentSampler, vec3f(tap, f32(si)).xy, i32(round(vec3f(tap, f32(si)).z))).x;
            lit += select(0.0f, 1.0f, (ndc.z - depthBias) < sd);
            taps++;
        }
    }
    return (lit / f32(taps)) * fade;
}

fn HGPhase(cosTheta : f32, g : f32) -> f32
{
    let g2 = g * g;
    let denom = max((1.0f + g2) + ((2.0f * g) * cosTheta), 9.9999997473787516355514526367188e-05f);
    return (1.0f - g2) / ((12.56637096405029296875f * denom) * sqrt(denom));
}

fn VolumetricLightScatter(origin : vec3f, rayDir : vec3f, maxDist : f32, dither : f32) -> vec3f
{
    if (maxDist < (mi.rtinfo.w * 4.0f))
    {
        return vec3f(0.0f);
    }
    let lightCount = clamp(i32(mi.lightinfo.w), 0, 100);
    var shadowedCount = 0;
    var shadowedLights : array<i32, 16>;
    for (var li = 0; (li < lightCount) && (shadowedCount < 16); li++)
    {
        if (smi.lightcol[li].w > 0.5f)
        {
            shadowedLights[shadowedCount] = li;
            shadowedCount++;
        }
    }
    if (shadowedCount == 0)
    {
        return vec3f(0.0f);
    }
    let stepSize = maxDist / 12.0f;
    var t = stepSize * dither;
    var transmittance = 1.0f;
    var scatter = vec3f(0.0f);
    for (var s = 0; s < 12; s++)
    {
        let p = origin + (rayDir * t);
        for (var k = 0; k < shadowedCount; k++)
        {
            let li_1 = shadowedLights[k];
            let si = k;
            let toLight = smi.lightpos[li_1].xyz - p;
            let dist2 = dot(toLight, toLight);
            let atten = 2.0f / (1.0f + (dist2 * 0.0500000007450580596923828125f));
            let maxContrib = atten * max(smi.lightcol[li_1].x, max(smi.lightcol[li_1].y, smi.lightcol[li_1].z));
            if (maxContrib < 0.00999999977648258209228515625f)
            {
                continue;
            }
            let param = p;
            let param_1 = si;
            let param_2 = 0.00150000001303851604461669921875f;
            let param_3 = 0;
            let vis = ShadowProject(param, param_1, param_2, param_3);
            if (vis <= 0.0f)
            {
                continue;
            }
            let L = toLight * inverseSqrt(max(dist2, 9.9999999747524270787835121154785e-07f));
            let param_4 = dot(L, -rayDir);
            let param_5 = 0.60000002384185791015625f;
            let phase = HGPhase(param_4, param_5);
            scatter += ((((smi.lightcol[li_1].xyz * atten) * vis) * phase) * transmittance);
        }
        transmittance *= exp((-0.0500000007450580596923828125f) * stepSize);
        t += stepSize;
    }
    return (scatter * 0.5f) * stepSize;
}

fn SampleRMA(uv : vec2f) -> vec3f
{
    return textureSample(defferedTexture, attachmentSampler, vec3f(uv, 1.0f).xy, i32(round(vec3f(uv, 1.0f).z))).xyz;
}

fn SampleNormal(uv : vec2f) -> vec3f
{
    return textureSample(defferedTexture, attachmentSampler, vec3f(uv, 2.0f).xy, i32(round(vec3f(uv, 2.0f).z))).xyz;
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

fn FresnelSchlick(cosTheta : f32, F0 : vec3f) -> vec3f
{
    let m = clamp(1.0f - cosTheta, 0.0f, 1.0f);
    let m2 = m * m;
    let m5 = (m2 * m2) * m;
    return F0 + ((vec3f(1.0f) - F0) * m5);
}

fn CreateTBN(N : vec3f) -> mat3x3f
{
    let up = select(vec3f(1.0f, 0.0f, 0.0f), vec3f(0.0f, 0.0f, 1.0f), vec3<bool>(abs(N.z) < 0.999000012874603271484375f));
    let T = normalize(cross(up, N));
    let B = cross(N, T);
    return mat3x3f(vec3f(T), vec3f(B), vec3f(N));
}

fn DistributionGGX(N : vec3f, H : vec3f, roughness : f32) -> f32
{
    let a = roughness * roughness;
    let a2 = a * a;
    let NdotH = max(dot(N, H), 0.0f);
    let denom = ((NdotH * NdotH) * (a2 - 1.0f)) + 1.0f;
    return a2 / (((3.1415927410125732421875f * denom) * denom) + 9.9999999747524270787835121154785e-07f);
}

fn GeometrySchlickGGX(NdotV : f32, roughness : f32) -> f32
{
    let r = roughness + 1.0f;
    let k = (r * r) / 8.0f;
    return NdotV / ((NdotV * (1.0f - k)) + k);
}

fn GeometrySmith(N : vec3f, V : vec3f, L : vec3f, roughness : f32) -> f32
{
    let param = max(dot(N, V), 0.0f);
    let param_1 = roughness;
    let param_2 = max(dot(N, L), 0.0f);
    let param_3 = roughness;
    return GeometrySchlickGGX(param, param_1) * GeometrySchlickGGX(param_2, param_3);
}

fn SampleGGX(V : vec3f, N : vec3f, F0 : vec3f, roughness : f32, Xi : vec2f) -> BRDFSample
{
    let param = N;
    let TBN = CreateTBN(param);
    let Vlocal = transpose(TBN) * V;
    let alpha = max(0.001000000047497451305389404296875f, roughness * roughness);
    let Vh = normalize(vec3f(alpha * Vlocal.x, alpha * Vlocal.y, Vlocal.z));
    let lensq = (Vh.x * Vh.x) + (Vh.y * Vh.y);
    var _845 : vec3f;
    if (lensq > 0.0f)
    {
        _845 = vec3f(-Vh.y, Vh.x, 0.0f) * inverseSqrt(lensq);
    }
    else
    {
        _845 = vec3f(1.0f, 0.0f, 0.0f);
    }
    let T1 = _845;
    let T2 = cross(Vh, T1);
    let r = sqrt(Xi.x);
    let phi = 6.283185482025146484375f * Xi.y;
    let t1 = r * cos(phi);
    var t2 = r * sin(phi);
    let s = 0.5f * (1.0f + Vh.z);
    t2 = mix(sqrt(max(0.0f, 1.0f - (t1 * t1))), t2, s);
    let Nh = ((T1 * t1) + (T2 * t2)) + (Vh * sqrt(max(0.0f, (1.0f - (t1 * t1)) - (t2 * t2))));
    let Hlocal = normalize(vec3f(alpha * Nh.x, alpha * Nh.y, max(0.0f, Nh.z)));
    let H = normalize(TBN * Hlocal);
    var result : BRDFSample;
    result.direction = reflect(-V, H);
    let NdotV = max(dot(N, V), 9.9999997473787516355514526367188e-05f);
    let NdotL = max(dot(N, result.direction), 9.9999997473787516355514526367188e-05f);
    let NdotH = max(dot(N, H), 9.9999997473787516355514526367188e-05f);
    let VdotH = max(dot(V, H), 9.9999997473787516355514526367188e-05f);
    let param_1 = VdotH;
    let param_2 = F0;
    let F = FresnelSchlick(param_1, param_2);
    let param_3 = N;
    let param_4 = H;
    let param_5 = roughness;
    let D = DistributionGGX(param_3, param_4, param_5);
    let param_6 = N;
    let param_7 = V;
    let param_8 = result.direction;
    let param_9 = roughness;
    let G = GeometrySmith(param_6, param_7, param_8, param_9);
    result.pdf = max((D * NdotH) / (4.0f * VdotH), 9.9999997473787516355514526367188e-06f);
    result.weight = ((F * G) * VdotH) / vec3f(max(NdotV * NdotH, 9.9999997473787516355514526367188e-06f));
    return result;
}

fn CosineHemisphere(xi : vec2f) -> vec3f
{
    let phi = 6.283185482025146484375f * xi.x;
    let cosTheta = sqrt(1.0f - xi.y);
    let sinTheta = sqrt(xi.y);
    return vec3f(cos(phi) * sinTheta, sin(phi) * sinTheta, cosTheta);
}

fn SampleDiffuse(albedo : vec3f, N : vec3f, Xi : vec2f) -> BRDFSample
{
    let param = N;
    let TBN = CreateTBN(param);
    let param_1 = Xi;
    let local = CosineHemisphere(param_1);
    var result : BRDFSample;
    result.direction = normalize(TBN * local);
    let NdotL = max(dot(N, result.direction), 0.0f);
    result.pdf = NdotL / 3.1415927410125732421875f;
    result.weight = albedo;
    return result;
}

fn finalSample(V : vec3f, N : vec3f, albedo : vec3f, roughness : f32, metallic : f32, rnd : vec3f) -> BRDFSample
{
    let F0 = mix(vec3f(0.039999999105930328369140625f), albedo, vec3f(metallic));
    let param = max(dot(N, V), 0.0f);
    let param_1 = F0;
    let F = FresnelSchlick(param, param_1);
    let specP = clamp(dot(F, vec3f(0.2125999927520751953125f, 0.715200006961822509765625f, 0.072200000286102294921875f)), 0.0500000007450580596923828125f, 0.949999988079071044921875f);
    var brdf : BRDFSample;
    if (rnd.x < specP)
    {
        let param_2 = V;
        let param_3 = N;
        let param_4 = F0;
        let param_5 = roughness;
        let param_6 = rnd.yz;
        brdf = SampleGGX(param_2, param_3, param_4, param_5, param_6);
        brdf.weight /= vec3f(specP);
    }
    else
    {
        let param_7 = albedo * (1.0f - metallic);
        let param_8 = N;
        let param_9 = rnd.yz;
        brdf = SampleDiffuse(param_7, param_8, param_9);
        brdf.weight /= vec3f(1.0f - specP);
    }
    return brdf;
}

fn ShadowTexelWorldSize(M : mat4x4f, clipW : f32) -> f32
{
    let xScale = length(vec3f(M[0].x, M[1].x, M[2].x));
    return ((2.0f / mi.resolutions.z) * clipW) / max(xScale, 9.9999999747524270787835121154785e-07f);
}

fn ShadowVisibility(worldPos : vec3f, N : vec3f, NdotL : f32, si : i32, extraOffset : f32, pcfRadius : i32) -> f32
{
    let M = smi.shadowViews[si];
    let w0 = dot(vec4f(M[0].w, M[1].w, M[2].w, M[3].w), vec4f(worldPos, 1.0f));
    if (w0 <= 0.0f)
    {
        return 0.0f;
    }
    let sinTheta = sqrt(max(1.0f - (NdotL * NdotL), 0.0f));
    let param = M;
    let param_1 = w0;
    let offset = ((ShadowTexelWorldSize(param, param_1) * 1.5f) * mix(0.5f, 1.0f, sinTheta)) + extraOffset;
    let p = worldPos + (N * offset);
    let param_2 = p;
    let param_3 = si;
    let param_4 = 0.0f;
    let param_5 = pcfRadius;
    return ShadowProject(param_2, param_3, param_4, param_5);
}

fn EvaluateDirectLighting(pos : vec3f, N : vec3f, V : vec3f, albedo : vec3f, roughness : f32, metallic : f32, shadowOffset : f32, pcfRadius : i32) -> vec3f
{
    let lightCount = clamp(i32(mi.lightinfo.w), 0, 100);
    let F0 = mix(vec3f(0.039999999105930328369140625f), albedo, vec3f(metallic));
    var total = vec3f(0.0f);
    var shadowIdx = 0;
    for (var li = 0; li < lightCount; li++)
    {
        var si = -1;
        if (smi.lightcol[li].w > 0.5f)
        {
            si = shadowIdx;
            shadowIdx++;
        }
        let lpos = smi.lightpos[li].xyz;
        let lcol = smi.lightcol[li].xyz;
        let lintens = 2.0f;
        let toLight = lpos - pos;
        let lightDist2 = dot(toLight, toLight);
        let atten = lintens / (1.0f + (lightDist2 * 0.0500000007450580596923828125f));
        let maxContrib = atten * max(lcol.x, max(lcol.y, lcol.z));
        if (maxContrib < 0.00999999977648258209228515625f)
        {
            continue;
        }
        let lightDist = sqrt(lightDist2);
        let L = toLight / vec3f(lightDist);
        let NdotL = max(dot(N, L), 0.0f);
        if (NdotL <= 0.0f)
        {
            continue;
        }
        var visibility = 1.0f;
        if (si >= 0)
        {
            let param = pos;
            let param_1 = N;
            let param_2 = NdotL;
            let param_3 = si;
            let param_4 = shadowOffset;
            let param_5 = pcfRadius;
            visibility = ShadowVisibility(param, param_1, param_2, param_3, param_4, param_5);
            if (visibility <= 0.0f)
            {
                continue;
            }
        }
        let H = normalize(V + L);
        let NdotV = max(dot(N, V), 9.9999997473787516355514526367188e-05f);
        let NdotH = max(dot(N, H), 9.9999997473787516355514526367188e-05f);
        let VdotH = max(dot(V, H), 9.9999997473787516355514526367188e-05f);
        let param_6 = VdotH;
        let param_7 = F0;
        let F = FresnelSchlick(param_6, param_7);
        let param_8 = N;
        let param_9 = H;
        let param_10 = roughness;
        let D = DistributionGGX(param_8, param_9, param_10);
        let param_11 = N;
        let param_12 = V;
        let param_13 = L;
        let param_14 = roughness;
        let G = GeometrySmith(param_11, param_12, param_13, param_14);
        let specular = (F * (D * G)) / vec3f(max((4.0f * NdotV) * NdotL, 9.9999997473787516355514526367188e-06f));
        let kD = (vec3f(1.0f) - F) * (1.0f - metallic);
        let diffuse = (kD * albedo) / vec3f(3.1415927410125732421875f);
        total += (((((diffuse + specular) * lcol) * atten) * NdotL) * visibility);
    }
    return total;
}

fn RayDirToUV(rayDir : vec3f, camForward : vec3f, camRight : vec3f, camUp : vec3f, aspect : f32, fovDeg : f32) -> vec2f
{
    let tanHalfFov = tan(radians(fovDeg) * 0.5f);
    let d = dot(rayDir, camForward);
    let x = dot(rayDir, camRight) / ((d * aspect) * tanHalfFov);
    let y = dot(rayDir, camUp) / (d * tanHalfFov);
    return (vec2f(x, y) * 0.5f) + vec2f(0.5f);
}

fn WorldPosToUVDepth(worldPos : vec3f, mvp : mat4x4f) -> vec3f
{
    let clip = mvp * vec4f(worldPos, 1.0f);
    let ndc = clip.xyz / vec3f(clip.w);
    return vec3f((ndc.xy * 0.5f) + vec2f(0.5f), ndc.z);
}

fn voxelRaycast(rayOrigin : ptr<function, vec3f>, rayDir : vec3f, outn : ptr<function, vec3f>) -> vec4f
{
    let voxelSize = mi.rtinfo.w;
    let gridMin = mi.rtinfo.xyz;
    let gridSize = mi.addinfo.yzw;
    let gridMax = gridMin + (gridSize * voxelSize);
    (*outn) = vec3f(0.0f, 1.0f, 0.0f);
    let invDir = vec3f(1.0f) / (rayDir + vec3f(9.9999997473787516355514526367188e-06f));
    let t0 = (gridMin - (*rayOrigin)) * invDir;
    let t1 = (gridMax - (*rayOrigin)) * invDir;
    let tMinV = min(t0, t1);
    let tMaxV2 = max(t0, t1);
    let tEnter = max(max(tMinV.x, tMinV.y), tMinV.z);
    let tExit = min(min(tMaxV2.x, tMaxV2.y), tMaxV2.z);
    if ((tEnter > tExit) || (tExit < 0.0f))
    {
        return vec4f(0.0f);
    }
    let t = max(tEnter, 0.0f);
    let entryPos = (*rayOrigin) + (rayDir * (t + 9.9999997473787516355514526367188e-06f));
    let localPos = (entryPos - gridMin) / vec3f(voxelSize);
    var voxel = clamp(vec3i(floor(localPos)), vec3i(0), vec3i(gridSize) - vec3i(1));
    let vstep = vec3i(sign(rayDir));
    let tDelta = abs(vec3f(voxelSize) / rayDir);
    let frac = localPos - floor(localPos);
    var _1236 : f32;
    if (rayDir.x > 0.0f)
    {
        _1236 = 1.0f - frac.x;
    }
    else
    {
        _1236 = frac.x;
    }
    var tMaxV : vec3f;
    tMaxV.x = _1236 * tDelta.x;
    var _1253 : f32;
    if (rayDir.y > 0.0f)
    {
        _1253 = 1.0f - frac.y;
    }
    else
    {
        _1253 = frac.y;
    }
    tMaxV.y = _1253 * tDelta.y;
    var _1270 : f32;
    if (rayDir.z > 0.0f)
    {
        _1270 = 1.0f - frac.z;
    }
    else
    {
        _1270 = frac.z;
    }
    tMaxV.z = _1270 * tDelta.z;
    var lastAxis = 0;
    var sawEmpty = false;
    var tps = 0.0f;
    var n : vec3f;
    for (var i = 0; i < 128; i++)
    {
        let _1300 = any((voxel < vec3i(0)));
        var _1309 : bool;
        if (!_1300)
        {
            _1309 = any(voxel >= vec3i(gridSize));
        }
        else
        {
            _1309 = _1300;
        }
        if (_1309)
        {
            return vec4f(0.0f);
        }
        let uvw = (vec3f(voxel) + vec3f(0.5f)) / gridSize;
        let cl = textureSample(texTexture, attachmentSampler, uvw);
        if (cl.w > 0.5f)
        {
            if (sawEmpty)
            {
                if (lastAxis == 0)
                {
                    n = vec3f(-f32(vstep.x), 0.0f, 0.0f);
                }
                else
                {
                    if (lastAxis == 1)
                    {
                        n = vec3f(0.0f, -f32(vstep.y), 0.0f);
                    }
                    else
                    {
                        n = vec3f(0.0f, 0.0f, -f32(vstep.z));
                    }
                }
                (*outn) = n;
                (*rayOrigin) += (rayDir * tps);
                return vec4f(cl.xyz, 1.0f);
            }
        }
        else
        {
            sawEmpty = true;
        }
        let _1383 = (tMaxV.x < tMaxV.y);
        var _1391 : bool;
        if (_1383)
        {
            _1391 = (tMaxV.x < tMaxV.z);
        }
        else
        {
            _1391 = _1383;
        }
        if (_1391)
        {
            tps = tMaxV.x;
            tMaxV.x += tDelta.x;
            voxel.x += vstep.x;
            lastAxis = 0;
        }
        else
        {
            if (tMaxV.y < tMaxV.z)
            {
                tps = tMaxV.y;
                tMaxV.y += tDelta.y;
                voxel.y += vstep.y;
                lastAxis = 1;
            }
            else
            {
                tps = tMaxV.z;
                tMaxV.z += tDelta.z;
                voxel.z += vstep.z;
                lastAxis = 2;
            }
        }
    }
    return vec4f(0.0f);
}

fn voxelplusssrt() -> vec3f
{
    let uv = vec2f(fuv.x, 1.0f - fuv.y);
    let fovDeg = dmi.deffrot[0].w;
    let aspect = mi.resolutions.x / mi.resolutions.y;
    let param = uv;
    let param_1 = fovDeg;
    var camForward : vec3f;
    var param_2 = camForward;
    var camRight : vec3f;
    var param_3 = camRight;
    var camUp : vec3f;
    var param_4 = camUp;
    let _1975 = get_raydir(param, param_1, &param_2, &param_3, &param_4);
    camForward = param_2;
    camRight = param_3;
    camUp = param_4;
    let primaryRay = _1975;
    let camOrigin = dmi.deffpos[0].xyz;
    let V = -primaryRay;
    let volBnUV = ((uv * 2.0f) + vec2f((mi.addinfo.x * 0.61803400516510009765625f) + 0.37000000476837158203125f)) - vec2f(1.0f) * floor(((uv * 2.0f) + vec2f((mi.addinfo.x * 0.61803400516510009765625f) + 0.37000000476837158203125f)) / vec2f(1.0f));
    let volDither = textureSample(noiseTexture, attachmentSampler, vec3f(volBnUV, 0.0f).xy, i32(round(vec3f(volBnUV, 0.0f).z))).w;
    let param_5 = uv;
    let d = SampleDepth(param_5);
    let hitSurface = (d < 0.99989998340606689453125f);
    var _2020 : vec3f;
    if (hitSurface)
    {
        let param_6 = d;
        let param_7 = uv;
        let param_8 = dmi.defferedMVPInverse[0];
        _2020 = WorldPosFromDepth(param_6, param_7, param_8);
    }
    else
    {
        _2020 = vec3f(0.0f);
    }
    let wrldpos = _2020;
    var _2035 : f32;
    if (hitSurface)
    {
        _2035 = distance(camOrigin, wrldpos);
    }
    else
    {
        _2035 = 40.0f;
    }
    let volDist = _2035;
    let param_9 = camOrigin;
    let param_10 = primaryRay;
    let param_11 = volDist;
    let param_12 = volDither;
    let volume = VolumetricLightScatter(param_9, param_10, param_11, param_12);
    if (!hitSurface)
    {
        return vec3f(0.004999999888241291046142578125f, 0.004999999888241291046142578125f, 0.012500000186264514923095703125f) + volume;
    }
    let param_13 = uv;
    var albedo = SampleAlbedo(param_13);
    let param_14 = uv;
    let rma = SampleRMA(param_14);
    let param_15 = uv;
    let normal = SampleNormal(param_15);
    let roughness = rma.x;
    let metallic = rma.y;
    let param_16 = wrldpos.xz;
    let fog = BoundaryFogFactor(param_16);
    albedo = mix(albedo, vec3f(0.004999999888241291046142578125f, 0.004999999888241291046142578125f, 0.012500000186264514923095703125f), vec3f(fog));
    let spp = 1;
    var result = vec3f(0.0f);
    var _2283 : i32;
    var param_48 : vec3f;
    var param_51 : vec3f;
    for (var j = 0; j < spp; j++)
    {
        let bnUV = ((uv * 2.0f) + vec2f((mi.addinfo.x + f32(j)) * 0.61803400516510009765625f)) - vec2f(1.0f) * floor(((uv * 2.0f) + vec2f((mi.addinfo.x + f32(j)) * 0.61803400516510009765625f)) / vec2f(1.0f));
        let bn = textureSample(noiseTexture, attachmentSampler, vec3f(bnUV, 0.0f).xy, i32(round(vec3f(bnUV, 0.0f).z)));
        var throughput = albedo;
        let param_17 = V;
        let param_18 = normal;
        let param_19 = albedo;
        let param_20 = roughness;
        let param_21 = metallic;
        let param_22 = bn.xyz;
        let brdf = finalSample(param_17, param_18, param_19, param_20, param_21, param_22);
        let rayDir = brdf.direction;
        throughput *= brdf.weight;
        let param_23 = wrldpos + (normal * 0.0500000007450580596923828125f);
        let param_24 = normal;
        let param_25 = V;
        let param_26 = albedo;
        let param_27 = roughness;
        let param_28 = metallic;
        let param_29 = 0.0f;
        let param_30 = 1;
        let direct = EvaluateDirectLighting(param_23, param_24, param_25, param_26, param_27, param_28, param_29, param_30);
        result += direct;
        var bouncePos = wrldpos;
        var bounceNormal = normal;
        var bounceAlbedo = vec3f(0.0f);
        var bounceRough = 0.85000002384185791015625f;
        var bounceMetal = 0.0f;
        var bounceHit = false;
        var bounceShadowOff = 0.0f;
        let param_31 = rayDir;
        let param_32 = camForward;
        let param_33 = camRight;
        let param_34 = camUp;
        let param_35 = aspect;
        let param_36 = fovDeg;
        let nextUV = RayDirToUV(param_31, param_32, param_33, param_34, param_35, param_36);
        let _2197 = nextUV.x >= 0.0f;
        var _2203 : bool;
        if (_2197)
        {
            _2203 = nextUV.x <= 1.0f;
        }
        else
        {
            _2203 = _2197;
        }
        var _2209 : bool;
        if (_2203)
        {
            _2209 = nextUV.y >= 0.0f;
        }
        else
        {
            _2209 = _2203;
        }
        var _2215 : bool;
        if (_2209)
        {
            _2215 = nextUV.y <= 1.0f;
        }
        else
        {
            _2215 = _2209;
        }
        let onScreen = _2215;
        let awayFromCam = dot(rayDir, normal) > 0.0f;
        if (onScreen && awayFromCam)
        {
            var marchPos = wrldpos + (normal * 0.0500000007450580596923828125f);
            var ssHit = false;
            let gMin = mi.rtinfo.xyz;
            let gMax = gMin + (mi.addinfo.yzw * mi.rtinfo.w);
            let invRay = vec3f(1.0f) / (rayDir + vec3f(9.9999997473787516355514526367188e-06f));
            let tb0 = (gMin - marchPos) * invRay;
            let tb1 = (gMax - marchPos) * invRay;
            let ssMaxT = min(min(max(tb0.x, tb1.x), max(tb0.y, tb1.y)), max(tb0.z, tb1.z));
            if (ssMaxT > 0.0f)
            {
                _2283 = min(64, i32(ceil(ssMaxT / 0.100000001490116119384765625f)));
            }
            else
            {
                _2283 = 64;
            }
            let ssMaxStep = _2283;
            for (var s = 0; s < ssMaxStep; s++)
            {
                marchPos += (rayDir * 0.100000001490116119384765625f);
                let param_37 = marchPos;
                let param_38 = dmi.defferedMVP[0];
                let uvd = WorldPosToUVDepth(param_37, param_38);
                let _2317 = (uvd.x < 0.0f);
                var _2324 : bool;
                if (!_2317)
                {
                    _2324 = uvd.x > 1.0f;
                }
                else
                {
                    _2324 = _2317;
                }
                var _2331 : bool;
                if (!_2324)
                {
                    _2331 = (uvd.y < 0.0f);
                }
                else
                {
                    _2331 = _2324;
                }
                var _2338 : bool;
                if (!_2331)
                {
                    _2338 = uvd.y > 1.0f;
                }
                else
                {
                    _2338 = _2331;
                }
                if (_2338)
                {
                    break;
                }
                let param_39 = uvd.xy;
                let sd = SampleDepth(param_39);
                let delta = uvd.z - sd;
                if ((delta > 0.0f) && (delta < 0.300000011920928955078125f))
                {
                    let param_40 = sd;
                    let param_41 = uvd.xy;
                    let param_42 = dmi.defferedMVPInverse[0];
                    bouncePos = WorldPosFromDepth(param_40, param_41, param_42);
                    let param_43 = uvd.xy;
                    bounceNormal = SampleNormal(param_43);
                    let param_44 = uvd.xy;
                    bounceAlbedo = SampleAlbedo(param_44);
                    let param_45 = uvd.xy;
                    let brma = SampleRMA(param_45);
                    bounceRough = brma.x;
                    bounceMetal = brma.y;
                    bounceHit = true;
                    ssHit = true;
                    break;
                }
            }
            if (!ssHit)
            {
                var voxOrigin = wrldpos + ((normal * mi.rtinfo.w) * 1.5f);
                var param_46 = voxOrigin;
                let param_47 = rayDir;
                let _2408 = voxelRaycast(&param_46, param_47, &param_48);
                voxOrigin = param_46;
                let voxNormal = param_48;
                let voxHit = _2408;
                if (voxHit.w > 0.5f)
                {
                    bouncePos = voxOrigin;
                    bounceNormal = voxNormal;
                    bounceAlbedo = voxHit.xyz;
                    bounceShadowOff = mi.rtinfo.w;
                    bounceHit = true;
                }
            }
        }
        else
        {
            var voxOrigin_1 = wrldpos + ((normal * mi.rtinfo.w) * 1.5f);
            var param_49 = voxOrigin_1;
            let param_50 = rayDir;
            let _2438 = voxelRaycast(&param_49, param_50, &param_51);
            voxOrigin_1 = param_49;
            let voxNormal_1 = param_51;
            let voxHit_1 = _2438;
            if (voxHit_1.w > 0.5f)
            {
                bouncePos = voxOrigin_1;
                bounceNormal = voxNormal_1;
                bounceAlbedo = voxHit_1.xyz;
                bounceShadowOff = mi.rtinfo.w;
                bounceHit = true;
            }
        }
        if (!bounceHit)
        {
            result += (throughput * vec3f(0.004999999888241291046142578125f, 0.004999999888241291046142578125f, 0.012500000186264514923095703125f));
            continue;
        }
        let bounceV = -rayDir;
        let param_52 = bouncePos + (bounceNormal * 0.0500000007450580596923828125f);
        let param_53 = bounceNormal;
        let param_54 = bounceV;
        let param_55 = bounceAlbedo;
        let param_56 = bounceRough;
        let param_57 = bounceMetal;
        let param_58 = bounceShadowOff;
        let param_59 = 0;
        let bounceDirect = EvaluateDirectLighting(param_52, param_53, param_54, param_55, param_56, param_57, param_58, param_59);
        result += (throughput * bounceDirect);
    }
    result /= vec3f(f32(spp));
    result += volume;
    result = min(result, vec3f(10.0f));
    return result;
}

fn frag_main()
{
    let uv = vec2f(fuv.x, 1.0f - fuv.y);
    let param = uv;
    let hlighted = SampleMaterial(param).w > 0.100000001490116119384765625f;
    let param_1 = uv;
    var orc = SampleAlbedo(param_1);
    let fac = select(1.0f, 0.85000002384185791015625f, hlighted);
    let param_2 = uv;
    orc = select(orc, vec3f(1.0f), vec3<bool>(SampleMaterial(param_2).w > 1.0f));
    outColor = vec4f(mix(orc, voxelplusssrt(), vec3f(fac)), 1.0f);
}

struct SPIRV_Cross_Input
{
    @location(0) fuv : vec2f,
}

struct SPIRV_Cross_Output
{
    @location(0) outColor : vec4f,
}

@fragment
fn main(stage_input : SPIRV_Cross_Input) -> SPIRV_Cross_Output
{
    fuv = stage_input.fuv;
    frag_main();
    var stage_output : SPIRV_Cross_Output;
    stage_output.outColor = outColor;
    return stage_output;
}
