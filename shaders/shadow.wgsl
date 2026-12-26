struct UniformBufferObject
{
    view : mat4x4f,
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

@group(0) @binding(0) var<uniform> ubo : UniformBufferObject;
@group(0) @binding(1) var<uniform> mi : MeshInput;

var<private> gl_Position : vec4f;
var<private> pos : vec3f;
var<private> uv : vec2f;
var<private> normal : vec3f;
var<private> tg : vec3f;
var<private> ctg : vec3f;

fn vert_main()
{
    gl_Position = (((ubo.view * mi.t) * mi.r) * mi.s) * vec4f(pos.x, pos.y, pos.z, 1.0f);
    gl_Position.z = 2.0f * gl_Position.z - gl_Position.w;
}

struct SPIRV_Cross_Input
{
    @location(0) pos : vec3f,
    @location(1) uv : vec2f,
    @location(2) normal : vec3f,
    @location(3) tg : vec3f,
    @location(4) ctg : vec3f,
}

struct SPIRV_Cross_Output
{
    @builtin(position) gl_Position : vec4f,
}

@vertex
fn main(stage_input : SPIRV_Cross_Input) -> SPIRV_Cross_Output
{
    pos = stage_input.pos;
    uv = stage_input.uv;
    normal = stage_input.normal;
    tg = stage_input.tg;
    ctg = stage_input.ctg;
    vert_main();
    var stage_output : SPIRV_Cross_Output;
    stage_output.gl_Position = gl_Position;
    return stage_output;
}
