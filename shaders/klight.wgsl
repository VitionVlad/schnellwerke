diagnostic(off, derivative_uniformity);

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

struct ShadowMatricesInput
{
    shadowViews : array<mat4x4f, 100>,
    lightpos : array<vec4f, 100>,
    lightcol : array<vec4f, 100>,
}

@group(0) @binding(0) var<uniform> mi : MeshInput;
@group(0) @binding(2) var<uniform> dmi : DefferedMatricesInput;
@group(0) @binding(1) var<uniform> smi : ShadowMatricesInput;
@group(0) @binding(3) var texTexture : texture_3d<f32>;
@group(0) @binding(8) var attachmentSampler : sampler;
@group(0) @binding(4) var defferedTexture : texture_2d_array<f32>;
@group(0) @binding(5) var defferedDepthTexture : texture_depth_2d_array;
@group(0) @binding(6) var shadowTexture : texture_depth_2d_array;
@group(0) @binding(7) var imageSampler : sampler;
@group(0) @binding(9) var noiseTexture : texture_2d<f32>;
@group(0) @binding(10) var noiseSampler : sampler;

var<private> fuv : vec2f;
var<private> outColor : vec4f;

fn get_raydir(uv : vec2f, fov : f32, camForward : ptr<function, vec3f>, camRight : ptr<function, vec3f>, camUp : ptr<function, vec3f>) -> vec3f
{
    let pitch = dmi.deffrot[0].x;
    let yaw = dmi.deffrot[0].y;
    (*camForward) = normalize(vec3f(cos(pitch) * sin(yaw), -sin(pitch), (-cos(pitch)) * cos(yaw)));
    let worldUp = vec3f(0.0f, 1.0f, 0.0f);
    (*camRight) = normalize(cross((*camForward), worldUp));
    (*camUp) = normalize(cross((*camRight), (*camForward)));
    let screen = vec2f((uv.x * 2.0f) - 1.0f, 1.0f - (uv.y * 2.0f));
    let aspect = mi.resolutions.x / mi.resolutions.y;
    let tansHalfFov = tan(radians(fov) * 0.5f);
    return normalize(((*camForward) + ((((*camRight) * screen.x) * aspect) * tansHalfFov)) + (((*camUp) * screen.y) * tansHalfFov));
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
    var _167 : f32;
    if (rayDir.x > 0.0f)
    {
        _167 = 1.0f - frac.x;
    }
    else
    {
        _167 = frac.x;
    }
    var tMaxV : vec3f;
    tMaxV.x = _167 * tDelta.x;
    var _184 : f32;
    if (rayDir.y > 0.0f)
    {
        _184 = 1.0f - frac.y;
    }
    else
    {
        _184 = frac.y;
    }
    tMaxV.y = _184 * tDelta.y;
    var _201 : f32;
    if (rayDir.z > 0.0f)
    {
        _201 = 1.0f - frac.z;
    }
    else
    {
        _201 = frac.z;
    }
    tMaxV.z = _201 * tDelta.z;
    var lastAxis = 0;
    var sawEmpty = false;
    var tps = 0.0f;
    var n : vec3f;
    for (var i = 0; i < 512; i++)
    {
        let _233 = any((voxel < vec3i(0)));
        var _242 : bool;
        if (!_233)
        {
            _242 = any(voxel >= vec3i(gridSize));
        }
        else
        {
            _242 = _233;
        }
        if (_242)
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
        let _321 = (tMaxV.x < tMaxV.y);
        var _329 : bool;
        if (_321)
        {
            _329 = (tMaxV.x < tMaxV.z);
        }
        else
        {
            _329 = _321;
        }
        if (_329)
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

fn frag_main()
{
    let uv = fuv;
    let fovDeg = dmi.deffrot[0].w;
    var rayOrigin = dmi.deffpos[0].xyz;
    let param = uv;
    let param_1 = fovDeg;
    var camForward : vec3f;
    var param_2 = camForward;
    var camRight : vec3f;
    var param_3 = camRight;
    var camUp : vec3f;
    var param_4 = camUp;
    let _496 = get_raydir(param, param_1, &param_2, &param_3, &param_4);
    camForward = param_2;
    camRight = param_3;
    camUp = param_4;
    let rayDir = _496;
    let voxelSize = mi.rtinfo.w;
    let gridMin = mi.rtinfo.xyz;
    let gridSize = mi.addinfo.yzw;
    let gridMax = gridMin + (gridSize * voxelSize);
    var param_5 = rayOrigin;
    let param_6 = rayDir;
    var param_7 : vec3f;
    let _525 = voxelRaycast(&param_5, param_6, &param_7);
    rayOrigin = param_5;
    let outn = param_7;
    outColor = _525;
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
